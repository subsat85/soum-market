import { test, expect } from '@playwright/test'
import { go, restore, sampleBackup, start } from './helpers'

test('dialogs fit the screen', async ({ page }) => {
  const shot = async (n: string) => { await page.waitForTimeout(250); await page.screenshot({ path: `test-results/shots/${test.info().project.name}-d-${n}.png` }) }
  const fits = async () => {
    const vp = page.viewportSize()!
    const b = (await page.getByRole('dialog').boundingBox())!
    expect(b.x >= 0 && b.y >= 0 && b.x + b.width <= vp.width && b.y + b.height <= vp.height).toBe(true)
  }
  await page.goto('./')
  await shot('setup')
  await start(page)
  await restore(page, sampleBackup())
  await shot('restore'); await fits()
  await page.getByRole('button', { name: 'استعادة النسخة' }).click()
  await expect(page.locator('main')).toContainText('استُعيدت نسخة')
  await go(page, '/settings')
  await page.getByLabel('الحد بالدينار').fill('40')
  await page.getByRole('button', { name: 'حفظ الحد' }).click()
  await go(page, '/')
  await page.getByRole('searchbox').fill('خ')
  await shot('search')
  await go(page, '/customers/c23')
  await page.getByRole('button', { name: 'تسجيل دفعة' }).click()
  await page.getByLabel('مبلغ الدفعة', { exact: true }).fill('5')
  await shot('payment'); await fits()
  await page.keyboard.press('Escape')
  await page.getByRole('list', { name: 'سجل العمليات' }).getByRole('button').nth(1).click()
  await shot('tx'); await fits()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(3500)
  await shot('account')
})
