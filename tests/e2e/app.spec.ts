import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { addCustomer, go, restore, sampleBackup, start } from './helpers'

test('daily work: debts, payments, edits, deletes, balances, persistence', async ({ page }) => {
  const { errors } = await start(page)
  await addCustomer(page, 'صهيب', '0791234567')
  const balance = page.getByTestId('balance')

  // Typed total of 10 JOD, with product names and no prices
  await page.getByRole('button', { name: 'تسجيل دين' }).click()
  const phone = test.info().project.name === 'iphone'
  if (phone) await page.getByLabel('مبلغ الدين بالدينار').fill('10')
  else for (const k of ['1', '0']) await page.getByRole('button', { name: k, exact: true }).click()
  for (const p of ['أرز', 'سكر', 'شيبس', 'عصير']) {
    await page.getByRole('button', { name: p, exact: true }).click()
    await expect(page.getByRole('button', { name: p, exact: true })).toHaveAttribute('aria-pressed', 'true')
  }
  // Rapid repeated taps save once
  await page.locator('button[type=submit]:visible').evaluate((b: HTMLButtonElement) => { b.click(); b.click(); b.click() })
  await expect(balance).toContainText('10.000')
  const ledger = page.getByRole('list', { name: 'سجل العمليات' })
  await expect(ledger.getByRole('listitem')).toHaveCount(1)
  await expect(ledger).toContainText('أرز، سكر، شيبس، عصير')

  // Product total through the keypad: 12.5 + 7.5 = 20
  await page.getByRole('button', { name: 'تسجيل دين' }).click()
  await page.getByRole('button', { name: 'حسب الأسعار' }).click()
  await page.getByRole('button', { name: 'أرز', exact: true }).click()
  if (phone) await page.getByLabel('سعر أرز').fill('12.5')
  else for (const k of ['1', '2', 'فاصلة عشرية', '5']) await page.getByRole('button', { name: k, exact: true }).click()
  await page.getByRole('button', { name: 'سكر', exact: true }).click()
  await page.getByLabel('سعر سكر').fill('٧٫٥')
  await page.locator('button[type=submit]:visible').click()
  await expect(balance).toContainText('30.000')
  await expect(ledger.getByRole('listitem')).toHaveCount(2)

  // Overpayment is blocked, a partial payment is accepted
  await page.getByRole('button', { name: 'تسجيل دفعة' }).click()
  const amount = page.getByLabel('مبلغ الدفعة', { exact: true })
  await amount.fill('30.001')
  await expect(page.getByRole('dialog').getByRole('button', { name: 'تسجيل الدفعة' })).toBeDisabled()
  await amount.fill('10')
  await page.getByRole('dialog').getByRole('button', { name: 'تسجيل الدفعة' }).click()
  await expect(balance).toContainText('20.000')

  // Edit the oldest debt from 10 to 11.250 and see the audit history
  await ledger.getByRole('button').last().click()
  await page.getByRole('dialog').getByRole('button', { name: 'تعديل' }).click()
  await page.getByLabel('مبلغ الدين بالدينار').fill('11.25')
  await page.locator('button[type=submit]:visible').click()
  await expect(balance).toContainText('21.250')
  await ledger.getByRole('button').last().click()
  await expect(page.getByRole('dialog')).toContainText('التعديلات السابقة')
  await expect(page.getByRole('dialog')).toContainText('11.250')
  await page.keyboard.press('Escape')

  // Delete the payment, show it, restore it
  await ledger.getByRole('button').first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'حذف' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'حذف الدفعة' }).click()
  await expect(balance).toContainText('31.250')
  await page.getByRole('button', { name: /إظهار المحذوف/ }).click()
  await ledger.getByRole('button').first().click()
  await page.getByRole('button', { name: 'استرجاع العملية' }).click()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'تعديل' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(balance).toContainText('21.250')

  // Full payment keeps every record
  await page.getByRole('button', { name: 'تسجيل دفعة' }).click()
  await page.getByRole('button', { name: /كامل المستحق/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'تسجيل الدفعة' }).click()
  await expect(balance).toContainText('0.000')
  await expect(ledger.getByRole('listitem')).toHaveCount(4)

  // Daily summary
  await go(page, '/daily')
  await expect(page.locator('main')).toContainText('31.250')
  await expect(page.getByTestId('debt-count')).toHaveText('عمليتان')

  // Everything is still there after a reload
  await page.reload()
  await go(page, '/customers')
  await page.getByRole('button', { name: /صهيب/ }).click()
  await expect(ledger.getByRole('listitem')).toHaveCount(4)
  expect(errors).toEqual([])
})

test('customers: duplicates, search, archive', async ({ page }) => {
  await start(page)
  await addCustomer(page, 'أحمد علي', '0791234567')
  await go(page, '/customers')
  await page.getByRole('button', { name: 'عميل جديد' }).click()
  await page.getByLabel('اسم العميل').fill('احمد على')
  await page.getByRole('button', { name: 'إضافة العميل' }).click()
  await expect(page.getByRole('dialog')).toContainText('يوجد عميل بنفس الاسم أو الرقم')
  await page.getByRole('button', { name: 'استخدام هذا العميل' }).click()
  await expect(page.getByRole('heading', { name: 'أحمد علي', level: 1 })).toBeVisible()

  await go(page, '/')
  const search = page.getByRole('searchbox')
  for (const q of ['احم', 'علي', '٤٥٦', '9627912']) {
    await search.fill(q)
    await expect(page.getByRole('list', { name: 'نتائج البحث' }).getByRole('listitem')).toHaveCount(1)
  }
  const wide = await page.evaluate(() => Array.from(document.querySelectorAll('.scroll')).some((e) => e.scrollWidth > e.clientWidth + 1))
  expect(wide).toBe(false)
  await page.getByRole('list', { name: 'نتائج البحث' }).getByRole('button', { name: /أحمد علي/ }).click()
  await page.getByRole('button', { name: 'تسجيل دين' }).click()
  await page.getByLabel('مبلغ الدين بالدينار').fill('60')
  await page.locator('button[type=submit]:visible').click()
  await expect(page.getByText('الرصيد أعلى من حد التنبيه')).toBeVisible()
  await page.getByRole('button', { name: 'حذف' }).click()
  await page.getByRole('button', { name: 'أرشفة العميل' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page).toHaveURL(/#\/customers$/)
  await page.getByLabel('تصفية').selectOption('archived')
  await page.getByRole('button', { name: /أحمد علي/ }).click()
  await expect(page.getByTestId('balance')).toContainText('60.000')
  await page.getByRole('button', { name: 'إعادة إلى القائمة' }).click()
  await expect(page.getByRole('button', { name: 'تسجيل دين' })).toBeEnabled()
})

test('backup, damaged file, restore', async ({ page }) => {
  await start(page)
  await addCustomer(page, 'عميل قديم')
  const file = sampleBackup()
  await restore(page, Buffer.from(file.toString().replace('"amountFils":', '"amountFils":1')))
  await expect(page.getByRole('alert')).toContainText('لم يتغيّر أي سجل')
  await restore(page, file)
  const replace = page.getByRole('button', { name: 'استبدال البيانات' })
  await expect(replace).toBeDisabled()
  await page.getByLabel('أفهم أن بياناتي الحالية ستُستبدل').check()
  await replace.click()
  await expect(page.locator('main')).toContainText('استُعيدت نسخة')
  await page.getByRole('button', { name: 'فحص الأرصدة' }).click()
  await expect(page.locator('main')).toContainText('كل الأرصدة مطابقة')

  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'تصدير نسخة احتياطية' }).click()])
  const out = JSON.parse(readFileSync(await dl.path(), 'utf8'))
  expect(out.data.customers).toHaveLength(24)
  expect(out.data.transactions).toHaveLength(24 * 14)
  expect(JSON.stringify(out)).not.toContain('عميل قديم')
})

test('choosing products: independent total, search, categories, repeats, removal', async ({ page }) => {
  await start(page)
  await addCustomer(page, 'صهيب')
  await page.getByRole('button', { name: 'تسجيل دين' }).click()
  const amount = page.getByLabel('مبلغ الدين بالدينار')
  const tile = (n: string) => page.getByRole('button', { name: n, exact: true })
  const chosen = page.getByRole('region', { name: 'المنتجات المختارة' })
  await amount.fill('10')
  await expect(tile('أرز')).toBeVisible()
  await tile('أرز').click(); await tile('سكر').click()
  await expect(amount).toHaveValue('10')
  await expect(chosen.getByRole('listitem')).toHaveCount(2)
  // A second tap removes; it never adds the product twice by accident
  await tile('سكر').click()
  await expect(chosen.getByRole('listitem')).toHaveCount(1)
  await tile('سكر').click()
  await page.getByRole('button', { name: 'إضافة أرز مرة أخرى' }).click()
  await expect(chosen.getByRole('listitem')).toHaveCount(3)
  await page.getByRole('button', { name: 'إزالة أرز' }).last().click()
  await page.getByRole('group', { name: 'الأقسام' }).getByRole('button', { name: 'مشروبات' }).click()
  await expect(tile('أرز')).toHaveCount(0)
  await tile('عصير').click()
  await page.getByLabel('ابحث عن منتج أو أضف جديدًا').fill('شوكو')
  await tile('شوكولاتة').click()
  await page.getByLabel('ابحث عن منتج أو أضف جديدًا').fill('كنافة')
  await page.getByRole('button', { name: 'إضافة', exact: true }).click()
  await expect(chosen).toContainText('كنافة')
  await expect(amount).toHaveValue('10')
  await page.locator('button[type=submit]:visible').click()
  await expect(page.getByTestId('balance')).toContainText('10.000')
  await expect(page.getByRole('list', { name: 'سجل العمليات' })).toContainText('أرز، سكر، عصير، شوكولاتة، كنافة')
})

test('products: drag to reorder, hide, and both survive a reload', async ({ page }) => {
  await start(page)
  await addCustomer(page, 'صهيب')
  await go(page, '/products')
  await page.getByRole('group', { name: 'الأقسام' }).getByRole('button', { name: 'ألبان ومبردات' }).click()
  const list = page.getByRole('list', { name: 'ألبان ومبردات' })
  const order = () => list.getByRole('button', { name: /^نقل/ }).evaluateAll((b) => b.map((x) => x.getAttribute('aria-label')!.slice(4)))
  expect(await order()).toEqual(['حليب', 'لبن', 'لبنة', 'جبنة', 'زبدة', 'بيض'])
  await page.getByRole('button', { name: 'نقل بيض' }).evaluate((b) => b.scrollIntoView({ block: 'end' }))
  const from = (await page.getByRole('button', { name: 'نقل بيض' }).boundingBox())!
  const to = (await page.getByRole('button', { name: 'نقل حليب' }).boundingBox())!
  await page.mouse.move(from.x + 20, from.y + 20)
  await page.mouse.down()
  await page.mouse.move(from.x + 10, from.y - 10, { steps: 4 })
  // Finish above the first item: near the edge of a small screen the list scrolls during the drag
  await page.mouse.move(to.x + 20, to.y - 30, { steps: 12 })
  await page.waitForTimeout(300)
  await page.mouse.move(to.x + 20, to.y - 34, { steps: 3 })
  await page.waitForTimeout(150)
  await page.mouse.up()
  const want = ['بيض', 'حليب', 'لبن', 'لبنة', 'جبنة', 'زبدة']
  await expect.poll(order).toEqual(want)
  await page.waitForTimeout(400)
  await page.getByLabel('إظهار زبدة').click()
  await expect(page.getByLabel('إظهار زبدة')).not.toBeChecked()
  await page.reload()
  await go(page, '/products')
  await page.getByRole('group', { name: 'الأقسام' }).getByRole('button', { name: 'ألبان ومبردات' }).click()
  await expect.poll(order).toEqual(want)
  // The debt screen follows the same order, without the hidden product
  await go(page, '/customers')
  await page.getByRole('button', { name: /صهيب/ }).click()
  await page.getByRole('button', { name: 'تسجيل دين' }).click()
  const tiles = page.getByRole('group', { name: 'ألبان ومبردات', exact: true }).getByRole('button')
  await expect.poll(() => tiles.evaluateAll((b) => b.map((x) => x.getAttribute('aria-label')))).toEqual(['بيض', 'حليب', 'لبن', 'لبنة', 'جبنة'])
})

test('statement PDF, WhatsApp fallback and offline use', async ({ page, context, browserName }) => {
  const { errors } = await start(page)
  await restore(page, sampleBackup(3, 40))
  await page.getByRole('button', { name: 'استعادة النسخة' }).click()
  await expect(page.locator('main')).toContainText('استُعيدت نسخة')
  if (browserName === 'chromium') {
    // From here on there is no internet at all
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
    await context.setOffline(true)
    await page.reload()
  }
  await go(page, '/reports?customer=c0')
  await page.getByRole('button', { name: 'آخر 3 أشهر' }).click()
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'تنزيل PDF' }).click()])
  // Safari's engine writes spaces in file names as underscores
  expect(dl.suggestedFilename()).toMatch(/^كشف[ _]حساب[ _]صهيب[ _]محمد[ _]\d{4}-\d\d-\d\d\.pdf$/)
  expect(readFileSync(await dl.path()).subarray(0, 5).toString()).toBe('%PDF-')
  await dl.saveAs(`test-results/${test.info().project.name}.pdf`)
  await page.getByRole('button', { name: 'WhatsApp غير ظاهر؟' }).click()
  expect(await page.getByRole('dialog').getByRole('link').getAttribute('href')).toMatch(/^https:\/\/wa\.me\/96279\d{7}\?text=/)
  expect(errors.filter((e) => !/ERR_INTERNET_DISCONNECTED/.test(e))).toEqual([])
})

test('opens straight on the dashboard, with the logo and no login anywhere', async ({ page }) => {
  await start(page)
  await expect(page).toHaveTitle('SOUM MARKET')
  await expect(page.getByTestId('total')).toContainText('إجمالي الذمم')
  await expect(page.locator('dialog, input[type=password]')).toHaveCount(0)
  await expect(page.getByText(/كلمة السر|دفتر الذمم/)).toHaveCount(0)
  const logos = page.locator('img[src*="logo"]:visible')
  expect(await logos.count()).toBeGreaterThan(0)
  for (const l of await logos.all()) {
    const r = await l.evaluate((i: HTMLImageElement) => { const b = i.getBoundingClientRect(); return { loaded: i.complete && i.naturalWidth > 0, ratio: b.width / b.height } })
    expect(r.loaded).toBe(true)
    expect(Math.abs(r.ratio - 2196 / 1064)).toBeLessThan(0.03)
  }
  await go(page, '/settings')
  await expect(page.getByText(/كلمة السر|القفل/)).toHaveCount(0)
})

test('the debt circle follows every change at once', async ({ page }) => {
  await start(page)
  const total = page.getByTestId('total')
  await expect(total).toContainText('0.000')
  const debt = async (jod: string) => {
    await page.getByRole('button', { name: 'تسجيل دين' }).click()
    await page.getByLabel('مبلغ الدين بالدينار').fill(jod)
    await page.locator('button[type=submit]:visible').click()
    await expect(page.getByTestId('balance')).toBeVisible()
  }
  await addCustomer(page, 'أحمد'); await debt('30')
  await addCustomer(page, 'سامر'); await debt('12.5')
  await go(page, '/'); await expect(total).toContainText('42.500')
  // Payment
  await go(page, '/customers'); await page.getByRole('button', { name: /أحمد/ }).click()
  await page.getByRole('button', { name: 'تسجيل دفعة' }).click()
  await page.getByLabel('مبلغ الدفعة', { exact: true }).fill('10')
  await page.getByRole('dialog').getByRole('button', { name: 'تسجيل الدفعة' }).click()
  await expect(page.getByTestId('balance')).toContainText('20.000')
  await go(page, '/'); await expect(total).toContainText('32.500')
  // Edit the debt from 30 to 25.250
  await go(page, '/customers'); await page.getByRole('button', { name: /أحمد/ }).click()
  await page.getByRole('list', { name: 'سجل العمليات' }).getByRole('button').last().click()
  await page.getByRole('dialog').getByRole('button', { name: 'تعديل' }).click()
  await page.getByLabel('مبلغ الدين بالدينار').fill('25.25')
  await page.locator('button[type=submit]:visible').click()
  await expect(page.getByTestId('balance')).toContainText('15.250')
  await go(page, '/'); await expect(total).toContainText('27.750')
  // Delete the payment
  await go(page, '/customers'); await page.getByRole('button', { name: /أحمد/ }).click()
  await page.getByRole('list', { name: 'سجل العمليات' }).getByRole('button').first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'حذف' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'حذف الدفعة' }).click()
  await expect(page.getByTestId('balance')).toContainText('25.250')
  await go(page, '/'); await expect(total).toContainText('37.750')
  // An archived customer still owes the money
  await go(page, '/customers'); await page.getByRole('button', { name: /سامر/ }).click()
  await page.getByRole('button', { name: 'حذف' }).click()
  await page.getByRole('button', { name: 'أرشفة العميل' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await go(page, '/'); await expect(total).toContainText('37.750')
})

test('no screen scrolls sideways and touch targets are large enough', async ({ page }) => {
  await start(page)
  await restore(page, sampleBackup())
  await page.getByRole('button', { name: 'استعادة النسخة' }).click()
  await expect(page.locator('main')).toContainText('استُعيدت نسخة')
  const shots: [string, string][] = [['home', '/'], ['customers', '/customers'], ['account', '/customers/c0'], ['debt-pick', '/debt/new'], ['debt', '/debt/new?customer=c0'], ['daily', '/daily'], ['reports', '/reports?customer=c0'], ['products', '/products'], ['audit', '/audit'], ['backup', '/backup'], ['settings', '/settings'], ['more', '/more']]
  for (const [name, hash] of shots) {
    await go(page, hash)
    await page.waitForTimeout(name === 'reports' ? 1200 : 350)
    if (name === 'debt') {
      await page.getByRole('button', { name: 'حسب الأسعار' }).click()
      for (const [p, v] of [['أرز', '2.5'], ['حليب', '1.25'], ['شاي', '']]) { await page.getByRole('button', { name: p, exact: true }).click(); if (v) await page.getByLabel(`سعر ${p}`).fill(v) }
    }
    await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png` })
    const report = await page.evaluate(() => {
      const wide = [document.documentElement, ...document.querySelectorAll<HTMLElement>('main, .scroll')].filter((e) => e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0).map((e) => e.className)
      const small = Array.from(document.querySelectorAll<HTMLElement>('button, a, select, input:not([type=checkbox]):not([type=file])')).filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.height < 40 || r.width < 40) && !e.closest('th, p') }).map((e) => `${e.tagName} ${e.textContent || e.getAttribute('aria-label')} ${Math.round(e.getBoundingClientRect().height)}`)
      // Any colour between blue-violet and pink that is not close to gray
      const purple = new Set<string>()
      for (const e of document.querySelectorAll('*')) for (const pseudo of [null, '::before', '::after']) {
        const s = getComputedStyle(e, pseudo)
        for (const v of [s.color, s.backgroundColor, s.backgroundImage, s.boxShadow, s.stroke, s.fill, s.outlineColor, s.borderTopColor]) for (const m of v.matchAll(/rgba?\((\d+), (\d+), (\d+)/g)) {
          const [r, g, b] = [+m[1], +m[2], +m[3]]
          const max = Math.max(r, g, b), d = max - Math.min(r, g, b)
          if (d < 30) continue
          const hue = ((max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + 360) % 360
          if (hue > 240 && hue < 335) purple.add(m[0])
        }
      }
      return { wide, small, purple: [...purple] }
    })
    expect(report, name).toEqual({ wide: [], small: [], purple: [] })
  }
})
