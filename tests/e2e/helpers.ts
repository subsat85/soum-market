import { createHash } from 'node:crypto'
import { expect, type Page } from '@playwright/test'

export const PASSWORD = 'secret-123'

export async function start(page: Page, store = 'سوبرماركت النور') {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto('./')
  await page.getByLabel(/^اسم المحل/).fill(store)
  await page.getByLabel(/^كلمة السر/).fill(PASSWORD)
  await page.getByLabel('أعد كتابة كلمة السر').fill(PASSWORD)
  await page.getByRole('button', { name: 'متابعة' }).click()
  const code = (await page.getByTestId('recovery-code').textContent())!
  await page.getByLabel('كتبت الرمز وحفظته').check()
  await page.getByRole('button', { name: 'متابعة' }).click()
  await expect(page.locator('main')).toBeVisible()
  return { errors, code }
}

export const go = (page: Page, hash: string) => page.evaluate((h) => { location.hash = h }, hash)

export async function addCustomer(page: Page, name: string, phone = '') {
  await go(page, '/customers')
  await page.getByRole('button', { name: 'عميل جديد' }).click()
  await page.getByLabel('اسم العميل').fill(name)
  await page.getByLabel(/^رقم الهاتف/).fill(phone)
  await page.getByRole('button', { name: 'إضافة العميل' }).click()
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible()
}

const DAY = 86_400_000
const key = (s: string) => s.replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')

/** A realistic store, as a valid backup file. */
export function sampleBackup(customerCount = 24, txPerCustomer = 14) {
  const NAMES = ['صهيب محمد', 'أحمد الخطيب', 'أم خالد', 'محمود العمري', 'فاطمة الزعبي', 'أبو يزن', 'ليلى حداد', 'سامر عبيدات', 'رنا بني هاني', 'خالد الشرع', 'إيمان الروسان', 'يوسف طلافحة']
  const GOODS = ['أرز', 'سكر', 'شيبس', 'عصير', 'زيت ذرة', 'شاي', 'حليب', 'خبز', 'بيض', 'معكرونة', 'لبنة', 'جبنة بيضاء', 'صابون', 'منظف أرضيات', 'مناديل', 'قهوة', 'تمر', 'عدس']
  const now = Date.now()
  let seed = 42
  const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n
  const products = GOODS.map((name, i) => ({ id: `p${i}`, name, nameKey: key(name), createdAt: now - 300 * DAY, updatedAt: now - 300 * DAY }))
  const customers: object[] = []
  const transactions: Record<string, unknown>[] = []
  for (let c = 0; c < customerCount; c++) {
    const name = NAMES[c % NAMES.length] + (c >= NAMES.length ? ` ${Math.floor(c / NAMES.length) + 1}` : '')
    customers.push({ id: `c${c}`, name, nameKey: '', phone: c % 5 === 4 ? null : `079${String(1234567 + c * 7919).slice(0, 7)}`, phoneKey: '', createdAt: now - 200 * DAY, updatedAt: now - 200 * DAY, lastViewedAt: now - c * 3_600_000, archivedAt: null, totalDebtFils: 0, totalPaidFils: 0 })
    let balance = 0
    for (let i = 0; i < txPerCustomer; i++) {
      const at = i === txPerCustomer - 1 && c < 6 ? now - (c + 1) * 600_000 : now - Math.floor(((txPerCustomer - i) * 170 * DAY) / txPerCustomer) - rnd(20) * 3_600_000
      const pay = i % 4 === 3 && balance > 2000
      const base = { id: `t${c}-${i}`, customerId: `c${c}`, occurredAt: at, updatedAt: at, deletedAt: null }
      if (pay) {
        const amountFils = Math.max(500, Math.floor((balance * (3 + rnd(5))) / 10 / 250) * 250)
        balance -= amountFils
        transactions.push({ ...base, type: 'payment', entryMode: 'manual', amountFils, items: [], notes: '' })
      } else {
        const items = Array.from({ length: 1 + rnd(5) }, () => products[rnd(products.length)]).filter((p, n, a) => a.indexOf(p) === n).map((p) => ({ productId: p.id, name: p.name, priceFils: i % 3 === 0 ? (1 + rnd(24)) * 250 : null }))
        const amountFils = i % 3 === 0 ? items.reduce((a, x) => a + x.priceFils!, 0) : (2 + rnd(40)) * 250
        balance += amountFils
        transactions.push({ ...base, type: 'debt', entryMode: i % 3 === 0 ? 'products' : 'manual', amountFils, items, notes: rnd(6) === 0 ? 'استلمها ابنه' : '' })
      }
    }
  }
  const data = { customers, products, transactions, settings: { key: 'app', storeName: 'سوبرماركت النور', alertEnabled: true, alertThresholdFils: 50_000, autoLockMinutes: 0 }, audit: [] }
  return Buffer.from(JSON.stringify({ format: 'smart-debt-book-backup', version: 1, exportedAt: new Date().toISOString(), checksum: createHash('sha256').update(JSON.stringify(data)).digest('hex'), data }))
}

export async function restore(page: Page, buffer: Buffer) {
  await go(page, '/backup')
  await page.locator('input[type=file]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer })
}
