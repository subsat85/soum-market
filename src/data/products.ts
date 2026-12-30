import { AppError } from '../domain/errors'
import { cleanName, searchKey } from '../domain/text'
import type { Product } from '../domain/types'
import { db, newId, writeAudit } from './db'

function clean(raw: string) {
  const name = cleanName(raw)
  if (!name) throw new AppError('اكتب اسم المنتج.')
  if (name.length > 60) throw new AppError('اسم المنتج طويل جدًا (60 حرفًا كحد أقصى).')
  return { name, nameKey: searchKey(name) }
}

/** Returns the existing product when the name is already in the list. */
export async function addProduct(raw: string): Promise<{ product: Product; existed: boolean }> {
  const c = clean(raw)
  return db.transaction('rw', db.products, async () => {
    const same = await db.products.where('nameKey').equals(c.nameKey).first()
    if (same) return { product: same, existed: true }
    const now = Date.now()
    const product: Product = { id: newId(), ...c, createdAt: now, updatedAt: now }
    await db.products.add(product)
    return { product, existed: false }
  })
}

export async function renameProduct(id: string, raw: string): Promise<void> {
  const c = clean(raw)
  await db.transaction('rw', db.products, db.audit, async () => {
    const old = await db.products.get(id)
    if (!old) throw new AppError('لم يعد هذا المنتج موجودًا.')
    if (old.name === c.name) return
    const same = await db.products.where('nameKey').equals(c.nameKey).first()
    if (same && same.id !== id) throw new AppError(`المنتج «${same.name}» موجود في القائمة.`)
    await db.products.update(id, { ...c, updatedAt: Date.now() })
    await writeAudit({ entity: 'product', entityId: id, customerId: null, action: 'update', label: c.name, before: { name: old.name }, after: { name: c.name } })
  })
}

/** Old transactions keep the product's name, because they store their own copy. */
export async function deleteProduct(id: string): Promise<void> {
  await db.transaction('rw', db.products, db.audit, async () => {
    const old = await db.products.get(id)
    if (!old) return
    await db.products.delete(id)
    await writeAudit({ entity: 'product', entityId: id, customerId: null, action: 'delete', label: old.name, before: { name: old.name }, after: null })
  })
}
