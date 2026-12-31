import { freshDb } from './setup'
import Dexie from 'dexie'
import { beforeEach, describe, expect, it } from 'vitest'
import { createBackup, parseBackup, readAll, restoreBackup } from '../../src/data/backup'
import { db, DB_NAME } from '../../src/data/db'
import { addMissingDefaults, addProduct, deleteCategory, deleteProduct, ensureCatalog, reorderCategories, reorderProducts, saveCategory, updateProduct } from '../../src/data/products'
import { byOrder, DEFAULT_CATALOG, OTHER_CATEGORY } from '../../src/domain/catalog'
import { searchKey } from '../../src/domain/text'

const names = async (cat: string) => (await db.products.where('categoryId').equals(cat).toArray()).sort(byOrder).map((p) => p.name)
const reopen = async () => { db.close(); await db.open() }

describe('starting catalogue', () => {
  beforeEach(freshDb)
  it('contains every requested product once, in 8 categories', async () => {
    const all = DEFAULT_CATALOG.flatMap((c) => c.products)
    expect(DEFAULT_CATALOG).toHaveLength(8)
    expect(all).toHaveLength(55)
    expect(new Set(all.map(searchKey)).size).toBe(55)
    await ensureCatalog()
    expect(await db.products.count()).toBe(55)
    expect(await names('cat-dairy')).toEqual(['حليب', 'لبن', 'لبنة', 'جبنة', 'زبدة', 'بيض'])
  })
  it('is added once, even when started several times together', async () => {
    await Promise.all([ensureCatalog(), ensureCatalog(), ensureCatalog()])
    await reopen(); await ensureCatalog()
    expect(await db.products.count()).toBe(55)
    expect(await db.categories.count()).toBe(8)
  })
  it('does not come back after the user deletes everything', async () => {
    await ensureCatalog()
    for (const p of await db.products.toArray()) await deleteProduct(p.id)
    await reopen(); await ensureCatalog()
    expect(await db.products.count()).toBe(0)
  })
  it('adds only the missing ready-made products on request', async () => {
    await addProduct('ارز'); await addProduct('منتج خاص')
    expect(await addMissingDefaults()).toBe(54)
    expect(await addMissingDefaults()).toBe(0)
    expect(await db.products.count()).toBe(56)
  })
})

describe('ordering and categories', () => {
  beforeEach(async () => { await freshDb(); await ensureCatalog() })
  it('keeps a custom order after reopening', async () => {
    const ids = (await db.products.where('categoryId').equals('cat-dairy').toArray()).sort(byOrder).map((p) => p.id)
    await reorderProducts('cat-dairy', [ids[5], ids[0], ids[4], ids[1], ids[2], ids[3]])
    const want = ['بيض', 'حليب', 'زبدة', 'لبن', 'لبنة', 'جبنة']
    expect(await names('cat-dairy')).toEqual(want)
    await reopen(); await ensureCatalog()
    expect(await names('cat-dairy')).toEqual(want)
    expect(await names('cat-drinks')).toEqual(DEFAULT_CATALOG[2].products)
    const { product } = await addProduct('قشطة', 'cat-dairy')
    expect((await names('cat-dairy')).at(-1)).toBe(product.name)
  })
  it('ignores unknown and repeated ids, and loses nothing', async () => {
    const ids = (await db.products.where('categoryId').equals('cat-dairy').toArray()).sort(byOrder).map((p) => p.id)
    await reorderProducts('cat-dairy', [ids[2], 'ghost', ids[2]])
    expect(await names('cat-dairy')).toEqual(['لبنة', 'حليب', 'لبن', 'جبنة', 'زبدة', 'بيض'])
  })
  it('adds, renames, orders and protects categories', async () => {
    const c = await saveCategory(null, 'خضار')
    await expect(saveCategory(null, 'خضار')).rejects.toThrow('موجود')
    await saveCategory(c, 'خضار وفواكه')
    const { product } = await addProduct('بندورة', c)
    await expect(deleteCategory(c)).rejects.toThrow('انقل')
    await updateProduct(product.id, { categoryId: OTHER_CATEGORY })
    expect((await names(OTHER_CATEGORY)).at(-1)).toBe('بندورة')
    await reorderCategories([c])
    expect((await db.categories.toArray()).sort(byOrder)[0].name).toBe('خضار وفواكه')
    await deleteCategory(c)
    expect(await db.categories.count()).toBe(8)
  })
  it('hides and shows products; adding a hidden name brings it back', async () => {
    const p = (await db.products.where('nameKey').equals(searchKey('دخان')).first())!
    await updateProduct(p.id, { active: false })
    expect((await db.products.get(p.id))!.active).toBe(false)
    expect((await addProduct('دخان')).existed).toBe(true)
    expect((await db.products.get(p.id))!.active).toBe(true)
  })
  it('keeps order, categories and hidden state through a backup', async () => {
    const ids = (await db.products.where('categoryId').equals('cat-snacks').toArray()).map((p) => p.id).reverse()
    await reorderProducts('cat-snacks', ids); await updateProduct(ids[0], { active: false }); await saveCategory(null, 'ألعاب')
    const before = await readAll()
    const { json } = await createBackup()
    await freshDb(); await ensureCatalog()
    await restoreBackup(await parseBackup(json))
    const after = await readAll()
    expect(after.products).toEqual(before.products)
    expect(after.categories).toEqual(before.categories)
  })
})

describe('upgrade from version 1', () => {
  const customer = { id: 'c1', name: 'صهيب', nameKey: 'صهيب', phone: '0791234567', phoneKey: '0791234567', createdAt: 1, updatedAt: 1, lastViewedAt: 1, archivedAt: null, totalDebtFils: 30_000, totalPaidFils: 10_000 }
  const txs = [
    { id: 't1', customerId: 'c1', type: 'debt', entryMode: 'products', amountFils: 30_000, items: [{ productId: 'p1', name: 'أرز', priceFils: 30_000 }], notes: 'ملاحظة', occurredAt: 5, updatedAt: 5, deletedAt: null },
    { id: 't2', customerId: 'c1', type: 'payment', entryMode: 'manual', amountFils: 10_000, items: [], notes: '', occurredAt: 6, updatedAt: 6, deletedAt: null },
  ]
  const auditRow = { id: 'a1', at: 3, entity: 'product', entityId: 'p1', customerId: null, action: 'update', label: 'أرز', before: { name: 'رز' }, after: { name: 'أرز' } }
  const settings = { key: 'app', storeName: 'النور', alertEnabled: true, alertThresholdFils: 70_000, autoLockMinutes: 15 }
  const auth = { key: 'auth', algorithm: 'PBKDF2-SHA-256', iterations: 1000, salt: 's', hash: 'h', recoverySalt: 'r', recoveryHash: 'q', updatedAt: 1 }
  const oldProducts = [{ id: 'p2', name: 'قشطة بلدية', nameKey: searchKey('قشطة بلدية'), createdAt: 1, updatedAt: 1 }, { id: 'p1', name: 'أرز', nameKey: searchKey('أرز'), createdAt: 1, updatedAt: 1 }, { id: 'p3', name: 'حليب', nameKey: searchKey('حليب'), createdAt: 1, updatedAt: 1 }]

  async function makeV1(products: object[]) {
    db.close(); await Dexie.delete(DB_NAME)
    const v1 = new Dexie(DB_NAME)
    v1.version(1).stores({ customers: 'id, nameKey, phoneKey, lastViewedAt', products: 'id, nameKey', transactions: 'id, customerId, occurredAt', audit: 'id, at, entityId, customerId', settings: 'key', meta: 'key' })
    await v1.table('customers').add(customer); await v1.table('transactions').bulkAdd(txs); await v1.table('audit').add(auditRow)
    await v1.table('settings').add(settings); await v1.table('meta').add(auth); await v1.table('products').bulkAdd(products)
    v1.close()
    await db.open(); await ensureCatalog()
  }
  const untouched = async () => {
    expect(await db.customers.toArray()).toEqual([customer])
    expect(await db.transactions.toArray()).toEqual(txs)
    expect(await db.audit.toArray()).toEqual([auditRow])
    expect(await db.settings.get('app')).toEqual(settings)
    // The login no longer exists, so its password hash is the one thing that is removed
    expect(await db.meta.get('auth')).toBeUndefined()
  }
  it('keeps all data and custom products, and adds no products to an existing list', async () => {
    await makeV1(oldProducts)
    await untouched()
    const products = await db.products.toArray()
    expect(products.map((p) => [p.id, p.name, p.categoryId, p.active]).sort()).toEqual([['p1', 'أرز', 'cat-basics', true], ['p2', 'قشطة بلدية', 'cat-other', true], ['p3', 'حليب', 'cat-dairy', true]])
  })
  it('adds the catalogue when the old list was empty', async () => {
    await makeV1([])
    await untouched()
    expect(await db.products.count()).toBe(55)
  })
  it('opens a version 2 database that had a password, keeping everything else', async () => {
    db.close(); await Dexie.delete(DB_NAME)
    const v2 = new Dexie(DB_NAME)
    v2.version(1).stores({ customers: 'id, nameKey, phoneKey, lastViewedAt', products: 'id, nameKey', transactions: 'id, customerId, occurredAt', audit: 'id, at, entityId, customerId', settings: 'key', meta: 'key' })
    v2.version(2).stores({ products: 'id, nameKey, categoryId', categories: 'id' })
    const category = { id: 'mine', name: 'قسمي', nameKey: 'قسمي', order: 0, createdAt: 1, updatedAt: 1 }
    const product = { ...oldProducts[0], categoryId: 'mine', order: 7, active: false }
    await v2.table('customers').add(customer); await v2.table('transactions').bulkAdd(txs); await v2.table('audit').add(auditRow)
    await v2.table('settings').add(settings); await v2.table('meta').bulkAdd([auth, { key: 'catalog', checkedAt: 1 }, { key: 'device', lastBackupAt: 9 }])
    await v2.table('categories').add(category); await v2.table('products').add(product)
    v2.close()
    await db.open(); await ensureCatalog()
    await untouched()
    expect(await db.categories.toArray()).toEqual([category])
    expect(await db.products.toArray()).toEqual([product])
    expect((await db.meta.toArray()).map((m) => m.key).sort()).toEqual(['catalog', 'device'])
  })
  it('restores a version 1 backup file', async () => {
    await freshDb(); await ensureCatalog()
    const data = { customers: [customer], products: oldProducts, transactions: txs, settings, audit: [auditRow] }
    const checksum = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(data)))).toString('hex')
    await restoreBackup(await parseBackup(JSON.stringify({ format: 'smart-debt-book-backup', version: 1, exportedAt: new Date().toISOString(), checksum, data })))
    expect(await db.customers.toArray()).toEqual([customer])
    expect(await db.transactions.toArray()).toEqual(txs)
    expect(await db.products.count()).toBe(3)
  })
})
