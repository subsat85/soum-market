import { AppError } from '../domain/errors'
import { assertAmount, formatFils, sumFils } from '../domain/money'
import { cleanName } from '../domain/text'
import type { Customer, EntryMode, Transaction, TxItem, TxType } from '../domain/types'
import { db, writeAudit } from './db'

export interface TxInput {
  type: TxType
  entryMode: EntryMode
  /** Ignored for `products`: the service adds up the prices itself. */
  amountFils: number
  items: TxItem[]
  notes: string
}

const snap = (t: Transaction) => ({ type: t.type, entryMode: t.entryMode, amountFils: t.amountFils, items: t.items, notes: t.notes })

function clean(input: TxInput): Pick<Transaction, 'type' | 'entryMode' | 'amountFils' | 'items' | 'notes'> {
  const notes = input.notes.trim()
  if (notes.length > 500) throw new AppError('الملاحظة طويلة جدًا (500 حرف كحد أقصى).')
  if (input.type === 'payment') {
    assertAmount(input.amountFils)
    return { type: 'payment', entryMode: 'manual', amountFils: input.amountFils, items: [], notes }
  }
  const byPrice = input.entryMode === 'products'
  const items = input.items.map((i) => {
    const name = cleanName(i.name)
    if (!name) throw new AppError('يوجد منتج بدون اسم.')
    const priceFils = byPrice ? i.priceFils : null
    if (priceFils !== null) assertAmount(priceFils)
    return { productId: i.productId, name, priceFils }
  })
  const amountFils = byPrice ? sumFils(items.map((i) => i.priceFils ?? 0)) : input.amountFils
  if (byPrice && amountFils === 0) throw new AppError('أدخل سعر منتج واحد على الأقل، أو انتقل إلى «مبلغ مباشر».')
  assertAmount(amountFils)
  return { type: 'debt', entryMode: input.entryMode, amountFils, items, notes }
}

export function totalsOf(txs: Iterable<Transaction>): { totalDebtFils: number; totalPaidFils: number } {
  let totalDebtFils = 0
  let totalPaidFils = 0
  for (const t of txs) {
    if (t.deletedAt !== null) continue
    if (t.type === 'debt') totalDebtFils += t.amountFils
    else totalPaidFils += t.amountFils
  }
  return { totalDebtFils, totalPaidFils }
}

/**
 * Recalculates the customer's totals from every record, inside the caller's transaction.
 * Throwing here rolls the whole operation back, so an invalid balance is never stored.
 */
async function settle(customer: Customer, message: (excess: number) => string): Promise<void> {
  const totals = totalsOf(await db.transactions.where('customerId').equals(customer.id).toArray())
  const balance = totals.totalDebtFils - totals.totalPaidFils
  if (balance < 0) throw new AppError(message(-balance))
  await db.customers.update(customer.id, totals)
}

async function load(id: string): Promise<{ tx: Transaction; customer: Customer }> {
  const tx = await db.transactions.get(id)
  if (!tx) throw new AppError('لم تعد هذه العملية موجودة.')
  const customer = await db.customers.get(tx.customerId)
  if (!customer) throw new AppError('لم يعد هذا العميل موجودًا.')
  return { tx, customer }
}

const belowPaid = (excess: number) =>
  `لا يمكن الحفظ: مجموع الدفعات سيزيد عن مجموع الديون بمقدار ${formatFils(excess)} د.أ. عدّل الدفعات أولًا.`

/** `id` is created with the form, so submitting the same form twice records it once. */
export async function createTransaction(id: string, customerId: string, input: TxInput): Promise<{ created: boolean }> {
  const data = clean(input)
  return db.transaction('rw', db.customers, db.transactions, async () => {
    if (await db.transactions.get(id)) return { created: false }
    const customer = await db.customers.get(customerId)
    if (!customer) throw new AppError('اختر العميل أولًا.')
    if (customer.archivedAt !== null) throw new AppError('هذا العميل مؤرشف. أعده إلى القائمة قبل تسجيل عمليات جديدة.')
    const now = Date.now()
    await db.transactions.add({ id, customerId, ...data, occurredAt: now, updatedAt: now, deletedAt: null })
    await settle(customer, (excess) => `الدفعة أكبر من الرصيد المتبقي (${formatFils(data.amountFils - excess)} د.أ).`)
    return { created: true }
  })
}

export async function updateTransaction(id: string, input: TxInput): Promise<{ changed: boolean }> {
  const data = clean(input)
  return db.transaction('rw', db.customers, db.transactions, db.audit, async () => {
    const { tx, customer } = await load(id)
    if (tx.deletedAt !== null) throw new AppError('هذه العملية محذوفة. استرجعها قبل تعديلها.')
    if (data.type !== tx.type) throw new AppError('لا يمكن تغيير نوع العملية.')
    const next: Transaction = { ...tx, ...data, updatedAt: Date.now() }
    if (JSON.stringify(snap(tx)) === JSON.stringify(snap(next))) return { changed: false }
    await db.transactions.put(next)
    await settle(customer, tx.type === 'debt' ? belowPaid : (x) => `الدفعة أكبر من المستحق بمقدار ${formatFils(x)} د.أ.`)
    await writeAudit({ entity: 'transaction', entityId: id, customerId: customer.id, action: 'update', label: customer.name, before: snap(tx), after: snap(next) })
    return { changed: true }
  })
}

export async function deleteTransaction(id: string): Promise<void> {
  await db.transaction('rw', db.customers, db.transactions, db.audit, async () => {
    const { tx, customer } = await load(id)
    if (tx.deletedAt !== null) return
    const now = Date.now()
    await db.transactions.update(id, { deletedAt: now, updatedAt: now })
    await settle(customer, (x) => `لا يمكن حذف هذا الدين: الدفعات المسجّلة ستزيد عن الديون بمقدار ${formatFils(x)} د.أ. احذف الدفعة المقابلة أولًا.`)
    await writeAudit({ entity: 'transaction', entityId: id, customerId: customer.id, action: 'delete', label: customer.name, before: snap(tx), after: null })
  })
}

export async function restoreTransaction(id: string): Promise<void> {
  await db.transaction('rw', db.customers, db.transactions, db.audit, async () => {
    const { tx, customer } = await load(id)
    if (tx.deletedAt === null) return
    await db.transactions.update(id, { deletedAt: null, updatedAt: Date.now() })
    await settle(customer, (x) => `لا يمكن استرجاع الدفعة: ستزيد عن المستحق بمقدار ${formatFils(x)} د.أ.`)
    await writeAudit({ entity: 'transaction', entityId: id, customerId: customer.id, action: 'restore', label: customer.name, before: null, after: snap(tx) })
  })
}

/** Compares every stored total with a fresh calculation and repairs differences. */
export async function verifyBalances(): Promise<{ checked: number; repaired: number }> {
  return db.transaction('rw', db.customers, db.transactions, async () => {
    const groups = new Map<string, Transaction[]>()
    await db.transactions.each((t) => {
      const g = groups.get(t.customerId)
      if (g) g.push(t)
      else groups.set(t.customerId, [t])
    })
    const customers = await db.customers.toArray()
    let repaired = 0
    for (const c of customers) {
      const t = totalsOf(groups.get(c.id) ?? [])
      if (t.totalDebtFils !== c.totalDebtFils || t.totalPaidFils !== c.totalPaidFils) {
        await db.customers.update(c.id, t)
        repaired++
      }
    }
    return { checked: customers.length, repaired }
  })
}
