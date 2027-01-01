import { expect, test, type Page } from '@playwright/test'
import { addCustomer, start } from './helpers'

// Visible page area in Safari (with its bars) and in the installed app
const SIZES: [string, number, number][] = [
  ['iPad mini landscape', 1133, 660], ['iPad 9.7 landscape', 1024, 672], ['iPad 10.2 landscape', 1080, 714], ['iPad 10.9 landscape', 1180, 724], ['iPad Pro 12.9 landscape', 1366, 928],
  ['iPad mini portrait', 744, 1037], ['iPad 9.7 portrait', 768, 928], ['iPad 10.9 portrait', 820, 1084], ['iPad Pro 12.9 portrait', 1024, 1270], ['iPad split view', 507, 660],
  ['iPhone SE', 375, 553], ['iPhone 15', 393, 659], ['desktop', 1440, 820],
]
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'فاصلة عشرية', '0', 'مسح آخر رقم']

/** Every control must be on screen and on top at its centre and near its corners. */
async function hidden(page: Page): Promise<string[]> {
  return page.getByRole('dialog').evaluate((dialog, keys) => {
    const buttons = Array.from(dialog.querySelectorAll('button'))
    const wanted: [string, Element | undefined][] = [
      ...keys.map((k): [string, Element | undefined] => [k, buttons.find((b) => b.getAttribute('aria-label') === k)]),
      ['amount', dialog.querySelector('input') ?? undefined],
      ['confirm', buttons.find((b) => b.type === 'submit')],
      ['cancel', buttons.find((b) => b.textContent === 'إلغاء')],
    ]
    return wanted.filter(([, el]) => {
      if (!el) return true
      const r = el.getBoundingClientRect()
      if (r.height < 42 || r.width < 44) return true
      const points = [[0.5, 0.5], [0.15, 0.15], [0.85, 0.15], [0.15, 0.85], [0.85, 0.85]]
      return points.some(([x, y]) => { const hit = document.elementFromPoint(r.left + r.width * x, r.top + r.height * y); return !hit || !(el === hit || el.contains(hit)) })
    }).map(([name]) => name)
  }, KEYS)
}

async function openPayment(page: Page) {
  await start(page)
  await addCustomer(page, 'صهيب')
  await page.getByRole('button', { name: 'تسجيل دين' }).click()
  await page.getByLabel('مبلغ الدين بالدينار').fill('30')
  await page.locator('button[type=submit]:visible').click()
  await expect(page.getByTestId('balance')).toContainText('30.000')
  await page.getByRole('button', { name: 'تسجيل دفعة' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.waitForTimeout(300)
}

test('payment keypad is fully visible on every screen size', async ({ page }) => {
  await openPayment(page)
  const problems: Record<string, string[]> = {}
  for (const [name, width, height] of SIZES) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(150)
    if (process.env.SHOTS && test.info().project.name === 'desktop') await page.screenshot({ path: `test-results/shots/pay-${name.replaceAll(' ', '-')}.png` })
    const h = await hidden(page)
    if (h.length) problems[name] = h
  }
  expect(problems).toEqual({})
})

test('payment keypad survives a wrong visible height from the browser', async ({ page }) => {
  await openPayment(page)
  // iPadOS can keep reporting the height it had while the system keyboard was open or the page was zoomed
  await page.evaluate(() => {
    Object.defineProperty(window.visualViewport, 'height', { configurable: true, get: () => 340 })
    window.visualViewport!.dispatchEvent(new Event('resize'))
  })
  await page.waitForTimeout(300)
  expect(await hidden(page)).toEqual([])
})

test('keypad entry, decimals, deletion, note and a partial payment', async ({ page }) => {
  await openPayment(page)
  const dialog = page.getByRole('dialog')
  const amount = page.getByLabel('مبلغ الدفعة', { exact: true })
  const press = async (...keys: string[]) => { for (const k of keys) await dialog.getByRole('button', { name: k, exact: true }).click() }
  const confirm = dialog.getByRole('button', { name: 'تسجيل الدفعة' })
  await press('1', '2', 'فاصلة عشرية', 'فاصلة عشرية', '7', '5', '0', '9')
  await expect(amount).toHaveValue('12.750')
  await press('مسح آخر رقم', 'مسح آخر رقم')
  await expect(amount).toHaveValue('12.7')
  await expect(dialog).toContainText('17.300')
  await press('مسح آخر رقم', 'مسح آخر رقم', 'مسح آخر رقم', 'مسح آخر رقم', '4', '5')
  await expect(amount).toHaveValue('45')
  await expect(dialog).toContainText('الدفعة أكبر من المستحق')
  await expect(confirm).toBeDisabled()
  expect(await hidden(page)).toEqual([])
  await press('مسح آخر رقم', 'مسح آخر رقم', '1', '0', 'فاصلة عشرية', '5')
  await dialog.getByRole('button', { name: 'إضافة ملاحظة' }).click()
  await page.getByLabel('ملاحظة').fill('نقدًا')
  await amount.focus()
  await confirm.click()
  await expect(page.getByTestId('balance')).toContainText('19.500')
  const ledger = page.getByRole('list', { name: 'سجل العمليات' })
  await expect(ledger.getByRole('listitem')).toHaveCount(2)
  await expect(ledger).toContainText('نقدًا')
})

test('while a note is typed the dialog stays above the system keyboard, then recovers', async ({ page }) => {
  await openPayment(page)
  await page.getByRole('button', { name: 'إضافة ملاحظة' }).click()
  await page.getByLabel('ملاحظة').focus()
  const full = page.viewportSize()!.height
  await page.evaluate((h) => {
    Object.defineProperty(window.visualViewport, 'height', { configurable: true, get: () => h })
    window.visualViewport!.dispatchEvent(new Event('resize'))
  }, full - 330)
  await expect.poll(async () => { const b = (await page.getByRole('dialog').boundingBox())!; return b.y + b.height <= full - 330 }).toBe(true)
  // The keyboard closes, but the browser still reports the old height
  await page.getByLabel('مبلغ الدفعة', { exact: true }).focus()
  await page.waitForTimeout(700)
  await page.getByRole('dialog').evaluate((d) => d.querySelector('.scroll')!.scrollTo(0, 0))
  expect(await hidden(page)).toEqual([])
})

test('dialogs never collapse to their header and footer', async ({ page }) => {
  // Seen on a real iPad: older Safari read the body's 0% flex basis as zero height, which left
  // a 192px dialog with one clipped row of keys. The body must be sized by its content.
  await openPayment(page)
  const body = page.getByRole('dialog').locator('.scroll')
  expect(await body.evaluate((e) => getComputedStyle(e).flexBasis)).toBe('auto')
  const [shown, content] = await body.evaluate((e) => [e.clientHeight, e.scrollHeight])
  expect(content - shown).toBeLessThanOrEqual(1)
})
