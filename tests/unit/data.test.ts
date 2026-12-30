import { beforeEach, describe, expect, it } from 'vitest'
import { freshDb, id } from './setup'
import { changePassword, getAuth, resetWithRecovery, setupPassword, verifyPassword } from '../../src/data/auth'
import { createBackup, parseBackup, readAll, restoreBackup } from '../../src/data/backup'
import { createCustomer, removeCustomer, unarchiveCustomer, updateCustomer } from '../../src/data/customers'
import { db } from '../../src/data/db'
import { addProduct, deleteProduct, renameProduct } from '../../src/data/products'
import { getSettings, saveSettings } from '../../src/data/settings'
import { createTransaction, deleteTransaction, restoreTransaction, updateTransaction, verifyBalances, type TxInput } from '../../src/data/transactions'
import { balanceOf, isOverLimit } from '../../src/domain/types'

const debt = (fils: number, extra: Partial<TxInput> = {}): TxInput => ({ type: 'debt', entryMode: 'manual', amountFils: fils, items: [], notes: '', ...extra })
const pay = (fils: number): TxInput => ({ type: 'payment', entryMode: 'manual', amountFils: fils, items: [], notes: '' })
const newCustomer = async (name = 'صهيب', phone = '') => { const c = id(); expect(await createCustomer(c, { name, phone })).toMatchObject({ ok: true }); return c }
const bal = async (c: string) => balanceOf((await db.customers.get(c))!)
const add = async (c: string, t: TxInput) => { const x = id(); await createTransaction(x, c, t); return x }

beforeEach(freshDb)

describe('customers', () => {
  it('blocks exact duplicates and asks about similar ones', async () => {
    await newCustomer('أحمد علي', '0791234567')
    expect(await createCustomer(id(), { name: 'احمد  علي', phone: '+962791234567' }, true)).toMatchObject({ ok: false, reason: 'exact' })
    expect(await createCustomer(id(), { name: 'احمد علي', phone: '' })).toMatchObject({ ok: false, reason: 'similar' })
    expect(await createCustomer(id(), { name: 'خالد', phone: '0791234567' })).toMatchObject({ ok: false, reason: 'similar' })
    expect(await createCustomer(id(), { name: 'احمد علي', phone: '' }, true)).toMatchObject({ ok: true })
    expect(await db.customers.count()).toBe(2)
  })
  it('rejects empty names and bad phones', async () => {
    await expect(createCustomer(id(), { name: '  ', phone: '' })).rejects.toThrow()
    await expect(createCustomer(id(), { name: 'س', phone: '12' })).rejects.toThrow()
  })
  it('audits edits', async () => {
    const c = await newCustomer()
    await updateCustomer(c, { name: 'صهيب ق', phone: '0790000000' })
    const [a] = await db.audit.toArray()
    expect(a).toMatchObject({ entity: 'customer', action: 'update', before: { name: 'صهيب', phone: null }, after: { name: 'صهيب ق', phone: '0790000000' } })
    expect(a.at).toBeGreaterThan(0)
  })
  it('archives a customer that has records and keeps every record', async () => {
    const c = await newCustomer()
    await add(c, debt(5000))
    expect(await removeCustomer(c)).toBe('archived')
    expect(await db.transactions.count()).toBe(1)
    await expect(createTransaction(id(), c, debt(1))).rejects.toThrow('مؤرشف')
    await unarchiveCustomer(c)
    await add(c, debt(1000))
    expect(await bal(c)).toBe(6000)
    expect(await removeCustomer(await newCustomer('بدون سجلات'))).toBe('deleted')
  })
})

describe('debts and payments', () => {
  it('follows the example: 30 - 10 = 20, then full payment', async () => {
    const c = await newCustomer()
    await add(c, debt(10_000)); await add(c, debt(20_000)); await add(c, pay(10_000))
    expect(await bal(c)).toBe(20_000)
    await add(c, pay(20_000))
    expect(await bal(c)).toBe(0)
    expect(await db.transactions.where('customerId').equals(c).count()).toBe(4)
  })
  it('refuses overpayment and leaves nothing behind', async () => {
    const c = await newCustomer()
    await add(c, debt(5000))
    await expect(createTransaction(id(), c, pay(5001))).rejects.toThrow('5.000')
    expect(await db.transactions.count()).toBe(1)
    expect(await bal(c)).toBe(5000)
  })
  it('calculates product totals itself and allows items without prices', async () => {
    const c = await newCustomer()
    const items = [{ productId: null, name: 'أرز', priceFils: 1_250 }, { productId: null, name: 'سكر', priceFils: 750 }, { productId: null, name: 'عصير', priceFils: null }]
    const t = await add(c, debt(999_999, { entryMode: 'products', items }))
    expect((await db.transactions.get(t))!.amountFils).toBe(2_000)
    const m = await add(c, debt(10_000, { items: items.map((i) => ({ ...i })) }))
    expect((await db.transactions.get(m))!.items.every((i) => i.priceFils === null)).toBe(true)
    await expect(createTransaction(id(), c, debt(0, { entryMode: 'products', items: [items[2]] }))).rejects.toThrow('سعر')
  })
  it('rejects invalid amounts', async () => {
    const c = await newCustomer()
    for (const n of [0, -5, 1.5, NaN, Infinity, 2_000_000_000]) await expect(createTransaction(id(), c, debt(n)), String(n)).rejects.toThrow()
    expect(await db.transactions.count()).toBe(0)
  })
  it('records a repeated submission once, even in parallel', async () => {
    const c = await newCustomer()
    const t = id()
    const r = await Promise.all([1, 2, 3].map(() => createTransaction(t, c, debt(4000))))
    expect(r.filter((x) => x.created)).toHaveLength(1)
    expect(await bal(c)).toBe(4000)
  })
  it('never overpays when two payments race', async () => {
    const c = await newCustomer()
    await add(c, debt(5000))
    const r = await Promise.allSettled([createTransaction(id(), c, pay(4000)), createTransaction(id(), c, pay(4000))])
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1)
    expect(await bal(c)).toBe(1000)
  })
  it('edits debts and payments, recalculates, keeps the date and audits both values', async () => {
    const c = await newCustomer()
    const d = await add(c, debt(10_000)); const p = await add(c, pay(4_000))
    const at = (await db.transactions.get(d))!.occurredAt
    await updateTransaction(d, debt(12_000, { notes: 'تصحيح' })); await updateTransaction(p, pay(5_000))
    expect(await bal(c)).toBe(7_000)
    expect((await db.transactions.get(d))!.occurredAt).toBe(at)
    const a = await db.audit.where('entityId').equals(d).first()
    expect(a).toMatchObject({ before: { amountFils: 10_000 }, after: { amountFils: 12_000, notes: 'تصحيح' } })
    expect(await updateTransaction(p, pay(5_000))).toEqual({ changed: false })
    expect(await db.audit.count()).toBe(2)
    await expect(updateTransaction(d, debt(4_999))).rejects.toThrow('0.001')
    await expect(updateTransaction(p, pay(12_001))).rejects.toThrow()
    expect(await bal(c)).toBe(7_000)
    expect(await db.audit.count()).toBe(2)
  })
  it('deletes, protects paid debts, and restores', async () => {
    const c = await newCustomer()
    const d = await add(c, debt(10_000)); const p = await add(c, pay(4_000))
    await expect(deleteTransaction(d)).rejects.toThrow('4.000')
    await deleteTransaction(p)
    expect(await bal(c)).toBe(10_000)
    await deleteTransaction(d)
    expect(await bal(c)).toBe(0)
    await expect(restoreTransaction(p)).rejects.toThrow()
    await restoreTransaction(d); await restoreTransaction(p)
    expect(await bal(c)).toBe(6_000)
    expect(await db.transactions.count()).toBe(2)
  })
  it('repairs a wrong stored total', async () => {
    const c = await newCustomer()
    await add(c, debt(3000))
    await db.customers.update(c, { totalDebtFils: 1 })
    expect(await verifyBalances()).toEqual({ checked: 1, repaired: 1 })
    expect(await bal(c)).toBe(3000)
  })
})

describe('products and settings', () => {
  it('keeps names in old transactions after rename and delete', async () => {
    const { product } = await addProduct('أرز')
    expect((await addProduct('ارز')).existed).toBe(true)
    const c = await newCustomer()
    const t = await add(c, debt(1000, { items: [{ productId: product.id, name: product.name, priceFils: null }] }))
    await renameProduct(product.id, 'أرز بسمتي'); await deleteProduct(product.id)
    expect((await db.transactions.get(t))!.items[0].name).toBe('أرز')
    const s = await addProduct('سكر'); await addProduct('شاي')
    await expect(renameProduct(s.product.id, 'شاي')).rejects.toThrow('موجود')
  })
  it('applies the alert threshold strictly above the limit', async () => {
    const c = await newCustomer()
    await add(c, debt(50_000))
    expect(isOverLimit((await db.customers.get(c))!, await getSettings())).toBe(false)
    await add(c, debt(1))
    expect(isOverLimit((await db.customers.get(c))!, await getSettings())).toBe(true)
    await saveSettings({ alertThresholdFils: 60_000 })
    expect(isOverLimit((await db.customers.get(c))!, await getSettings())).toBe(false)
    await expect(saveSettings({ alertThresholdFils: 0 })).rejects.toThrow()
  })
})

describe('backup', () => {
  async function seed() {
    const c = await newCustomer('صهيب', '0791234567')
    const { product } = await addProduct('أرز')
    const d = await add(c, debt(0, { entryMode: 'products', items: [{ productId: product.id, name: 'أرز', priceFils: 30_000 }] }))
    await add(c, pay(10_000)); await updateTransaction(d, debt(35_000)); await deleteTransaction(await add(c, debt(500)))
    await saveSettings({ storeName: 'سوبرماركت النور' })
    return c
  }
  it('restores exactly what was exported', async () => {
    const c = await seed()
    const before = await readAll()
    const { json } = await createBackup()
    await freshDb()
    await newCustomer('عميل آخر')
    const parsed = await parseBackup(json)
    expect(parsed.summary).toMatchObject({ customers: 1, products: 1, debts: 1, payments: 1, balanceFils: 25_000 })
    await restoreBackup(parsed)
    const after = await readAll()
    expect(after.customers).toEqual(before.customers)
    expect(after.transactions).toEqual(before.transactions)
    expect(after.products).toEqual(before.products)
    expect(after.settings).toEqual(before.settings)
    expect(after.audit.length).toBe(before.audit.length + 1)
    expect(await bal(c)).toBe(25_000)
  })
  it('never contains the password', async () => {
    await setupPassword('secret1', 1000)
    const { json } = await createBackup()
    const a = (await getAuth())!
    expect(json.includes(a.hash) || json.includes(a.salt)).toBe(false)
  })
  it('refuses damaged, foreign, newer and inconsistent files, and changes nothing', async () => {
    await seed()
    const { json } = await createBackup()
    const before = JSON.stringify(await readAll())
    const re = async (edit: (f: any) => void, sign = true) => {
      const f = JSON.parse(json); edit(f)
      if (sign) f.checksum = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(f.data)))).toString('hex')
      return JSON.stringify(f)
    }
    const bad = [
      '', 'hello', '[]', '{}', json.slice(0, -20),
      await re((f) => { f.data.transactions[0].amountFils = 1 }, false),
      await re((f) => { f.format = 'other' }), await re((f) => { f.version = 99 }),
      await re((f) => { f.data.transactions[0].amountFils = -5 }), await re((f) => { f.data.transactions[0].amountFils = 1.5 }),
      await re((f) => { f.data.transactions[0].customerId = 'ghost' }), await re((f) => { delete f.data.audit }),
      await re((f) => { f.data.transactions.push(f.data.transactions[0]) }),
      await re((f) => { f.data.transactions.find((t: any) => t.type === 'payment').amountFils = 99_000_000 }),
    ]
    for (const [i, b] of bad.entries()) await expect(parseBackup(b), `case ${i}`).rejects.toThrow()
    expect(JSON.stringify(await readAll())).toBe(before)
  })
})

describe('password', () => {
  it('stores only salted hashes; verifies, changes and recovers', async () => {
    const code = await setupPassword('كلمة سر 1', 1000)
    const a = (await getAuth())!
    expect(JSON.stringify(a)).not.toContain('كلمة سر 1')
    expect(JSON.stringify(a)).not.toContain(code)
    expect(await verifyPassword('كلمة سر 1')).toBe(true)
    expect(await verifyPassword('كلمة سر 2')).toBe(false)
    await expect(setupPassword('another1', 1000)).rejects.toThrow()
    await expect(changePassword('wrong-one', 'newpass1')).rejects.toThrow()
    await changePassword('كلمة سر 1', 'newpass1')
    expect((await getAuth())!.salt).not.toBe(a.salt)
    await expect(resetWithRecovery(code, 'another1')).rejects.toThrow()
    const c2 = await changePassword('newpass1', 'newpass2')
    await resetWithRecovery(c2.toLowerCase().replaceAll('-', ' '), 'final-pass')
    expect(await verifyPassword('final-pass')).toBe(true)
  })
  it('uses a strong work factor and unique salts', async () => {
    await setupPassword('same-pass')
    const a = (await getAuth())!
    await freshDb(); await setupPassword('same-pass')
    const b = (await getAuth())!
    expect(a.iterations).toBe(600_000)
    expect(a.salt).not.toBe(b.salt); expect(a.hash).not.toBe(b.hash)
  })
})
