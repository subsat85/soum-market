import { AppError } from '../domain/errors'
import { byOrder, defaultCategories, defaultProducts, OTHER_CATEGORY } from '../domain/catalog'
import { cleanName, searchKey } from '../domain/text'
import type { Category, Product } from '../domain/types'
import { db, newId, writeAudit } from './db'

function clean(raw: string, what: 'المنتج' | 'القسم' = 'المنتج') {
  const name = cleanName(raw)
  if (!name) throw new AppError(`اكتب اسم ${what}.`)
  if (name.length > 60) throw new AppError(`اسم ${what} طويل جدًا (60 حرفًا كحد أقصى).`)
  return { name, nameKey: searchKey(name) }
}

/**
 * Runs once per device. The ready-made list is added only to an empty catalogue, and the
 * marker keeps it from coming back after the user deletes products on purpose.
 */
export async function ensureCatalog(): Promise<void> {
  await db.transaction('rw', db.products, db.categories, db.meta, async () => {
    if (await db.meta.get('catalog')) return
    const now = Date.now()
    if ((await db.products.count()) === 0) {
      if ((await db.categories.count()) === 0) await db.categories.bulkAdd(defaultCategories(now))
      const have = new Set((await db.categories.toArray()).map((c) => c.id))
      await db.products.bulkAdd(defaultProducts(now).filter((p) => have.has(p.categoryId)))
    }
    await db.meta.put({ key: 'catalog', checkedAt: now })
  })
}

async function nextOrder(categoryId: string): Promise<number> {
  const all = await db.products.where('categoryId').equals(categoryId).toArray()
  return all.reduce((m, p) => Math.max(m, p.order + 1), 0)
}

/** Inside a transaction: a category that certainly exists. */
async function resolveCategory(wanted: string | undefined): Promise<string> {
  if (wanted && (await db.categories.get(wanted))) return wanted
  if (await db.categories.get(OTHER_CATEGORY)) return OTHER_CATEGORY
  const first = (await db.categories.toArray()).sort(byOrder)[0]
  if (first) return first.id
  const now = Date.now()
  await db.categories.add(defaultCategories(now).find((c) => c.id === OTHER_CATEGORY)!)
  return OTHER_CATEGORY
}

/** Returns the existing product when the name is already in the list, and enables it again if it was hidden. */
export async function addProduct(raw: string, categoryId?: string): Promise<{ product: Product; existed: boolean }> {
  const c = clean(raw)
  return db.transaction('rw', db.products, db.categories, async () => {
    const same = await db.products.where('nameKey').equals(c.nameKey).first()
    if (same) {
      if (!same.active) await db.products.update(same.id, { active: true, updatedAt: Date.now() })
      return { product: { ...same, active: true }, existed: true }
    }
    const now = Date.now()
    const cat = await resolveCategory(categoryId)
    const product: Product = { id: newId(), ...c, categoryId: cat, order: await nextOrder(cat), active: true, createdAt: now, updatedAt: now }
    await db.products.add(product)
    return { product, existed: false }
  })
}

export async function updateProduct(id: string, patch: { name?: string; categoryId?: string; active?: boolean }): Promise<void> {
  await db.transaction('rw', db.products, db.categories, db.audit, async () => {
    const old = await db.products.get(id)
    if (!old) throw new AppError('لم يعد هذا المنتج موجودًا.')
    const next = { ...old }
    if (patch.name !== undefined) {
      Object.assign(next, clean(patch.name))
      const same = await db.products.where('nameKey').equals(next.nameKey).first()
      if (same && same.id !== id) throw new AppError(`المنتج «${same.name}» موجود في القائمة.`)
    }
    if (patch.active !== undefined) next.active = patch.active
    if (patch.categoryId !== undefined && patch.categoryId !== old.categoryId) {
      if (!(await db.categories.get(patch.categoryId))) throw new AppError('لم يعد هذا القسم موجودًا.')
      next.order = await nextOrder(patch.categoryId)
      next.categoryId = patch.categoryId
    }
    if (next.name === old.name && next.categoryId === old.categoryId && next.active === old.active) return
    next.updatedAt = Date.now()
    await db.products.put(next)
    const view = async (p: Product) => ({ name: p.name, category: (await db.categories.get(p.categoryId))?.name ?? '', active: p.active })
    await writeAudit({ entity: 'product', entityId: id, customerId: null, action: 'update', label: next.name, before: await view(old), after: await view(next) })
  })
}

export const renameProduct = (id: string, name: string) => updateProduct(id, { name })

/** Old transactions keep the product's name, because they store their own copy. */
export async function deleteProduct(id: string): Promise<void> {
  await db.transaction('rw', db.products, db.audit, async () => {
    const old = await db.products.get(id)
    if (!old) return
    await db.products.delete(id)
    await writeAudit({ entity: 'product', entityId: id, customerId: null, action: 'delete', label: old.name, before: { name: old.name }, after: null })
  })
}

/** Saves positions 0, 1, 2… Anything missing from `ids` keeps its place after them. */
async function saveOrder(table: typeof db.products | typeof db.categories, rows: { id: string; order: number; name: string }[], ids: string[]) {
  const known = new Map(rows.map((r) => [r.id, r]))
  const wanted = [...new Set(ids)].filter((id) => known.has(id))
  const rest = rows.filter((r) => !wanted.includes(r.id)).sort(byOrder).map((r) => r.id)
  for (const [order, id] of [...wanted, ...rest].entries()) if (known.get(id)!.order !== order) await (table as typeof db.products).update(id, { order })
}

export async function reorderProducts(categoryId: string, ids: string[]): Promise<void> {
  await db.transaction('rw', db.products, async () => saveOrder(db.products, await db.products.where('categoryId').equals(categoryId).toArray(), ids))
}

export async function reorderCategories(ids: string[]): Promise<void> {
  await db.transaction('rw', db.categories, async () => saveOrder(db.categories, await db.categories.toArray(), ids))
}

export async function saveCategory(id: string | null, raw: string): Promise<string> {
  const c = clean(raw, 'القسم')
  return db.transaction('rw', db.categories, db.audit, async () => {
    const all = await db.categories.toArray()
    if (all.some((x) => x.nameKey === c.nameKey && x.id !== id)) throw new AppError(`القسم «${c.name}» موجود.`)
    const now = Date.now()
    if (id === null) {
      const row: Category = { id: newId(), ...c, order: all.reduce((m, x) => Math.max(m, x.order + 1), 0), createdAt: now, updatedAt: now }
      await db.categories.add(row)
      return row.id
    }
    const old = all.find((x) => x.id === id)
    if (!old) throw new AppError('لم يعد هذا القسم موجودًا.')
    if (old.name !== c.name) {
      await db.categories.update(id, { ...c, updatedAt: now })
      await writeAudit({ entity: 'category', entityId: id, customerId: null, action: 'update', label: c.name, before: { name: old.name }, after: { name: c.name } })
    }
    return id
  })
}

export async function deleteCategory(id: string): Promise<void> {
  await db.transaction('rw', db.categories, db.products, db.audit, async () => {
    const old = await db.categories.get(id)
    if (!old) return
    if (await db.products.where('categoryId').equals(id).count()) throw new AppError(`انقل منتجات «${old.name}» إلى قسم آخر أو احذفها أولًا.`)
    if ((await db.categories.count()) === 1) throw new AppError('يجب أن يبقى قسم واحد على الأقل.')
    await db.categories.delete(id)
    await writeAudit({ entity: 'category', entityId: id, customerId: null, action: 'delete', label: old.name, before: { name: old.name }, after: null })
  })
}

/** Adds only the ready-made products whose names are missing. Nothing existing changes. */
export async function addMissingDefaults(): Promise<number> {
  return db.transaction('rw', db.products, db.categories, async () => {
    const keys = new Set((await db.products.toArray()).map((p) => p.nameKey))
    const now = Date.now()
    const missing = defaultProducts(now).filter((p) => !keys.has(p.nameKey))
    for (const p of missing) {
      if (!(await db.categories.get(p.categoryId))) {
        const d = defaultCategories(now).find((c) => c.id === p.categoryId)!
        const all = await db.categories.toArray()
        const same = all.find((c) => c.nameKey === d.nameKey)
        if (same) p.categoryId = same.id
        else await db.categories.add({ ...d, order: all.reduce((m, x) => Math.max(m, x.order + 1), 0) })
      }
      await db.products.add({ ...p, id: newId(), order: await nextOrder(p.categoryId) })
    }
    return missing.length
  })
}

