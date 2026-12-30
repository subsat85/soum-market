import { AppError } from '../domain/errors'
import { cleanName, phoneKey, searchKey } from '../domain/text'
import { balanceOf, type Customer } from '../domain/types'
import { db, writeAudit } from './db'

export interface CustomerInput { name: string; phone: string }

const snap = (c: Customer) => ({ name: c.name, phone: c.phone })

function clean(input: CustomerInput) {
  const name = cleanName(input.name)
  if (!name) throw new AppError('اكتب اسم العميل.')
  if (name.length > 80) throw new AppError('اسم العميل طويل جدًا (80 حرفًا كحد أقصى).')
  const phone = cleanName(input.phone)
  const pk = phoneKey(phone)
  if (phone && (pk.length < 6 || pk.length > 15)) throw new AppError('رقم الهاتف غير صحيح. صحّحه أو اتركه فارغًا.')
  return { name, nameKey: searchKey(name), phone: phone || null, phoneKey: pk }
}

/** Customers that share the name or the phone number. */
export async function findSimilar(input: CustomerInput, exceptId?: string): Promise<{ exact: Customer | null; similar: Customer[] }> {
  const c = clean(input)
  const found = new Map<string, Customer>()
  for (const x of await db.customers.where('nameKey').equals(c.nameKey).toArray()) found.set(x.id, x)
  if (c.phoneKey) for (const x of await db.customers.where('phoneKey').equals(c.phoneKey).toArray()) found.set(x.id, x)
  if (exceptId) found.delete(exceptId)
  const similar = [...found.values()]
  return { similar, exact: similar.find((x) => x.nameKey === c.nameKey && x.phoneKey === c.phoneKey) ?? null }
}

export type SaveCustomerResult = { ok: true; id: string } | { ok: false; reason: 'exact' | 'similar'; matches: Customer[] }

export async function createCustomer(id: string, input: CustomerInput, allowSimilar = false): Promise<SaveCustomerResult> {
  const c = clean(input)
  return db.transaction('rw', db.customers, async () => {
    // The form owns the id, so a second submission of the same form changes nothing.
    if (await db.customers.get(id)) return { ok: true as const, id }
    const { exact, similar } = await findSimilar(input)
    if (exact) return { ok: false as const, reason: 'exact' as const, matches: [exact] }
    if (similar.length && !allowSimilar) return { ok: false as const, reason: 'similar' as const, matches: similar }
    const now = Date.now()
    await db.customers.add({ id, ...c, createdAt: now, updatedAt: now, lastViewedAt: now, archivedAt: null, totalDebtFils: 0, totalPaidFils: 0 })
    return { ok: true as const, id }
  })
}

export async function updateCustomer(id: string, input: CustomerInput, allowSimilar = false): Promise<SaveCustomerResult> {
  const c = clean(input)
  return db.transaction('rw', db.customers, db.audit, async () => {
    const old = await db.customers.get(id)
    if (!old) throw new AppError('لم يعد هذا العميل موجودًا.')
    if (old.name === c.name && old.phone === c.phone) return { ok: true as const, id }
    const { exact, similar } = await findSimilar(input, id)
    if (exact) return { ok: false as const, reason: 'exact' as const, matches: [exact] }
    if (similar.length && !allowSimilar) return { ok: false as const, reason: 'similar' as const, matches: similar }
    const next = { ...old, ...c, updatedAt: Date.now() }
    await db.customers.put(next)
    await writeAudit({ entity: 'customer', entityId: id, customerId: id, action: 'update', label: c.name, before: snap(old), after: snap(next) })
    return { ok: true as const, id }
  })
}

/**
 * A customer with any financial record (deleted ones included) is archived, never erased.
 * Only a customer without records is really deleted.
 */
export async function removeCustomer(id: string): Promise<'archived' | 'deleted'> {
  return db.transaction('rw', db.customers, db.transactions, db.audit, async () => {
    const c = await db.customers.get(id)
    if (!c) throw new AppError('لم يعد هذا العميل موجودًا.')
    const records = await db.transactions.where('customerId').equals(id).count()
    if (records === 0) {
      await db.customers.delete(id)
      await writeAudit({ entity: 'customer', entityId: id, customerId: id, action: 'delete', label: c.name, before: snap(c), after: null })
      return 'deleted' as const
    }
    const now = Date.now()
    await db.customers.update(id, { archivedAt: now, updatedAt: now })
    await writeAudit({ entity: 'customer', entityId: id, customerId: id, action: 'archive', label: c.name, before: { ...snap(c), balanceFils: balanceOf(c) }, after: null })
    return 'archived' as const
  })
}

export async function unarchiveCustomer(id: string): Promise<void> {
  await db.transaction('rw', db.customers, db.audit, async () => {
    const c = await db.customers.get(id)
    if (!c || c.archivedAt === null) return
    await db.customers.update(id, { archivedAt: null, updatedAt: Date.now() })
    await writeAudit({ entity: 'customer', entityId: id, customerId: id, action: 'restore', label: c.name, before: null, after: snap(c) })
  })
}

export async function markViewed(id: string): Promise<void> {
  await db.customers.update(id, { lastViewedAt: Date.now() })
}
