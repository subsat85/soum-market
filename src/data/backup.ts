import { defaultCategories, placeOldProducts } from '../domain/catalog'
import { AppError } from '../domain/errors'
import { isValidAmount, sumFils } from '../domain/money'
import { phoneKey, searchKey } from '../domain/text'
import { DEFAULT_SETTINGS, type AuditEntry, type Category, type Customer, type Product, type Settings, type Transaction, type TxItem } from '../domain/types'
import { db, writeAudit } from './db'
import { getSettings } from './settings'
import { totalsOf } from './transactions'

export const BACKUP_FORMAT = 'smart-debt-book-backup'
/** 2 added product categories, order and hiding. Files of version 1 are still accepted. */
export const BACKUP_VERSION = 2

export interface BackupData { customers: Customer[]; categories: Category[]; products: Product[]; transactions: Transaction[]; settings: Settings; audit: AuditEntry[] }
export interface BackupSummary { customers: number; products: number; debts: number; payments: number; audit: number; balanceFils: number }
export interface BackupFile {
  format: typeof BACKUP_FORMAT
  version: number
  exportedAt: string
  summary: BackupSummary
  /** SHA-256 of JSON.stringify(data): detects a damaged or hand-edited file. */
  checksum: string
  data: BackupData
}

async function sha256(text: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('')
}

export function summarize(d: BackupData): BackupSummary {
  const t = totalsOf(d.transactions)
  const live = d.transactions.filter((x) => x.deletedAt === null)
  return {
    customers: d.customers.length,
    products: d.products.length,
    debts: live.filter((x) => x.type === 'debt').length,
    payments: live.filter((x) => x.type === 'payment').length,
    audit: d.audit.length,
    balanceFils: t.totalDebtFils - t.totalPaidFils,
  }
}

export async function readAll(): Promise<BackupData> {
  return db.transaction('r', [db.customers, db.categories, db.products, db.transactions, db.settings, db.audit], async () => ({
    customers: await db.customers.toArray(),
    categories: await db.categories.toArray(),
    products: await db.products.toArray(),
    transactions: await db.transactions.toArray(),
    settings: await getSettings(),
    audit: await db.audit.toArray(),
  }))
}

/** The password is left out on purpose: a restored copy opens with the device's own password. */
export async function createBackup(): Promise<{ json: string; fileName: string; summary: BackupSummary }> {
  const data = await readAll()
  const now = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  const summary = summarize(data)
  const file: BackupFile = { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: now.toISOString(), summary, checksum: await sha256(JSON.stringify(data)), data }
  return {
    json: JSON.stringify(file),
    fileName: `debt-book-backup-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}.json`,
    summary,
  }
}

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStr = (v: unknown): v is string => typeof v === 'string'
const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 100
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= 8.64e15
const isTimeOrNull = (v: unknown) => v === null || isTime(v)

function need(ok: boolean, what: string): asserts ok {
  if (!ok) throw new AppError(`الملف غير صالح للاستعادة: ${what}. لم يتغيّر أي سجل.`)
}

function uniqueIds(rows: { id: string }[], what: string) {
  need(new Set(rows.map((r) => r.id)).size === rows.length, `${what} مكررة`)
}

function list(v: unknown, what: string): Obj[] {
  need(Array.isArray(v) && v.every(isObj), `قائمة ${what} غير موجودة أو تالفة`)
  return v
}

/** Rebuilds every record field by field, so unknown or malformed fields never reach the database. */
function parseData(raw: unknown, version: number): BackupData {
  need(isObj(raw), 'لا يحتوي على بيانات')

  const customers = list(raw.customers, 'العملاء').map((c): Customer => {
    need(isId(c.id) && isStr(c.name) && c.name.trim() !== '' && (c.phone === null || isStr(c.phone)) && isTime(c.createdAt) && isTime(c.updatedAt) && isTime(c.lastViewedAt) && isTimeOrNull(c.archivedAt), 'سجل عميل تالف')
    return {
      id: c.id, name: c.name, nameKey: searchKey(c.name), phone: c.phone as string | null, phoneKey: phoneKey(c.phone as string | null),
      createdAt: c.createdAt, updatedAt: c.updatedAt, lastViewedAt: c.lastViewedAt, archivedAt: c.archivedAt as number | null, totalDebtFils: 0, totalPaidFils: 0,
    }
  })
  uniqueIds(customers, 'سجلات عملاء')

  const isOrder = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
  const base = (p: Obj, what: string) => {
    need(isId(p.id) && isStr(p.name) && p.name.trim() !== '' && isTime(p.createdAt) && isTime(p.updatedAt), `سجل ${what} تالف`)
    return { id: p.id, name: p.name, nameKey: searchKey(p.name), createdAt: p.createdAt, updatedAt: p.updatedAt }
  }
  let categories: Category[]
  let products: Product[]
  if (version === 1) {
    categories = defaultCategories(Date.now())
    products = placeOldProducts(list(raw.products, 'المنتجات').map((p) => base(p, 'منتج')))
  } else {
    categories = list(raw.categories, 'الأقسام').map((c) => { need(isOrder(c.order), 'ترتيب قسم غير صحيح'); return { ...base(c, 'قسم'), order: c.order } })
    uniqueIds(categories, 'سجلات أقسام')
    const known = new Set(categories.map((c) => c.id))
    products = list(raw.products, 'المنتجات').map((p) => {
      need(isStr(p.categoryId) && known.has(p.categoryId), 'منتج في قسم غير موجود')
      need(isOrder(p.order) && typeof p.active === 'boolean', 'ترتيب منتج غير صحيح')
      return { ...base(p, 'منتج'), categoryId: p.categoryId, order: p.order, active: p.active }
    })
  }
  uniqueIds(products, 'سجلات منتجات')

  const byId = new Map(customers.map((c) => [c.id, c]))
  const transactions = list(raw.transactions, 'العمليات').map((t): Transaction => {
    need(isId(t.id) && isId(t.customerId) && isTime(t.occurredAt) && isTime(t.updatedAt) && isTimeOrNull(t.deletedAt) && isStr(t.notes), 'سجل عملية تالف')
    need(t.type === 'debt' || t.type === 'payment', 'نوع عملية غير معروف')
    need(t.entryMode === 'manual' || t.entryMode === 'products', 'طريقة إدخال غير معروفة')
    need(isValidAmount(t.amountFils), 'مبلغ عملية غير صحيح')
    need(byId.has(t.customerId), 'عملية لعميل غير موجود')
    const items = list(t.items, 'منتجات العملية').map((i): TxItem => {
      need(isStr(i.name) && (i.productId === null || isId(i.productId)) && (i.priceFils === null || isValidAmount(i.priceFils)), 'منتج تالف داخل عملية')
      return { productId: i.productId as string | null, name: i.name, priceFils: i.priceFils as number | null }
    })
    if (t.entryMode === 'products') need(sumFils(items.map((i) => i.priceFils ?? 0)) === t.amountFils, 'مجموع أسعار المنتجات لا يساوي مبلغ العملية')
    return { id: t.id, customerId: t.customerId, type: t.type, entryMode: t.entryMode, amountFils: t.amountFils, items, notes: t.notes, occurredAt: t.occurredAt, updatedAt: t.updatedAt, deletedAt: t.deletedAt as number | null }
  })
  uniqueIds(transactions, 'سجلات عمليات')

  const groups = new Map<string, Transaction[]>()
  for (const t of transactions) {
    const g = groups.get(t.customerId)
    if (g) g.push(t)
    else groups.set(t.customerId, [t])
  }
  for (const c of customers) {
    Object.assign(c, totalsOf(groups.get(c.id) ?? []))
    need(c.totalDebtFils >= c.totalPaidFils, `دفعات العميل «${c.name}» أكبر من ديونه`)
  }

  const s = raw.settings
  need(isObj(s) && isStr(s.storeName) && typeof s.alertEnabled === 'boolean' && isValidAmount(s.alertThresholdFils) && Number.isSafeInteger(s.autoLockMinutes) && (s.autoLockMinutes as number) >= 0, 'الإعدادات تالفة')
  const settings: Settings = { ...DEFAULT_SETTINGS, storeName: s.storeName, alertEnabled: s.alertEnabled, alertThresholdFils: s.alertThresholdFils, autoLockMinutes: s.autoLockMinutes as number }

  const audit = list(raw.audit, 'سجل التعديلات').map((a): AuditEntry => {
    need(isId(a.id) && isTime(a.at) && isStr(a.entity) && isStr(a.entityId) && isStr(a.action) && isStr(a.label) && (a.customerId === null || isStr(a.customerId)) && (a.before === null || isObj(a.before)) && (a.after === null || isObj(a.after)), 'سجل تعديل تالف')
    return { id: a.id, at: a.at, entity: a.entity as AuditEntry['entity'], entityId: a.entityId, customerId: a.customerId as string | null, action: a.action as AuditEntry['action'], label: a.label, before: a.before as Obj | null, after: a.after as Obj | null }
  })
  uniqueIds(audit, 'سجلات تعديل')

  return { customers, categories, products, transactions, settings, audit }
}

export interface ParsedBackup { exportedAt: number; summary: BackupSummary; data: BackupData }

export async function parseBackup(text: string): Promise<ParsedBackup> {
  let f: unknown
  try { f = JSON.parse(text.replace(/^\ufeff/, '')) } catch { throw new AppError('الملف ليس نسخة احتياطية مقروءة، أو أنه لم يُحفظ كاملًا. لم يتغيّر أي سجل.') }
  need(isObj(f) && f.format === BACKUP_FORMAT, 'ليس نسخة احتياطية من دفتر الذمم')
  need(Number.isSafeInteger(f.version) && (f.version as number) >= 1, 'رقم إصدار النسخة غير معروف')
  if ((f.version as number) > BACKUP_VERSION) throw new AppError('هذه النسخة من إصدار أحدث للتطبيق. حدّث التطبيق ثم أعد المحاولة.')
  need(isStr(f.checksum) && (await sha256(JSON.stringify(f.data))) === f.checksum, 'المحتوى تغيّر أو تلف بعد التصدير')
  const exportedAt = Date.parse(String(f.exportedAt))
  need(Number.isFinite(exportedAt), 'تاريخ التصدير غير صحيح')
  const data = parseData(f.data, f.version as number)
  return { exportedAt, summary: summarize(data), data }
}

/** Replaces everything in one transaction: either the whole copy is restored or nothing changes. */
export async function restoreBackup(b: ParsedBackup): Promise<void> {
  await db.transaction('rw', [db.customers, db.categories, db.products, db.transactions, db.settings, db.audit], async () => {
    const before = summarize({ customers: await db.customers.toArray(), categories: [], products: await db.products.toArray(), transactions: await db.transactions.toArray(), settings: DEFAULT_SETTINGS, audit: await db.audit.toArray() })
    await Promise.all([db.customers.clear(), db.categories.clear(), db.products.clear(), db.transactions.clear(), db.settings.clear(), db.audit.clear()])
    await db.customers.bulkAdd(b.data.customers)
    await db.categories.bulkAdd(b.data.categories)
    await db.products.bulkAdd(b.data.products)
    await db.transactions.bulkAdd(b.data.transactions)
    await db.settings.add(b.data.settings)
    await db.audit.bulkAdd(b.data.audit)
    const count = await db.transactions.count()
    if (count !== b.data.transactions.length) throw new AppError('لم تكتمل الاستعادة، وبقيت بياناتك السابقة كما هي.')
    await writeAudit({ entity: 'backup', entityId: 'restore', customerId: null, action: 'import', label: 'استعادة نسخة احتياطية', before, after: { ...b.summary, exportedAt: b.exportedAt } })
  })
}

export async function getLastBackupAt(): Promise<number | null> {
  const r = await db.meta.get('device')
  return r?.key === 'device' ? r.lastBackupAt : null
}
export async function markBackedUp(): Promise<void> {
  await db.meta.put({ key: 'device', lastBackupAt: Date.now() })
}
