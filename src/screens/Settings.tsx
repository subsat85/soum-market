import { useEffect, useState } from 'react'
import { saveSettings } from '../data/settings'
import { AppError } from '../domain/errors'
import { filsToInput, parseFils } from '../domain/money'
import { AmountInput, Field, Notice, Page, Section, useSubmit, useToast } from '../ui/kit'
import { useApp } from '../ui/state'

export default function Settings() {
  const { settings } = useApp()
  const toast = useToast()
  const [store, setStore] = useState(settings.storeName)
  const [limit, setLimit] = useState(filsToInput(settings.alertThresholdFils))
  useEffect(() => { setStore(settings.storeName); setLimit(filsToInput(settings.alertThresholdFils)) }, [settings.storeName, settings.alertThresholdFils])
  const a = useSubmit()
  const b = useSubmit()

  return (
    <Page title="الإعدادات">
      <div className="space-y-6">
        <Section title="المحل">
          <form className="flex flex-wrap items-end gap-3 px-6 pt-3 pb-6" onSubmit={(e) => { e.preventDefault(); void a.run(async () => { await saveSettings({ storeName: store }); toast('حُفظ اسم المحل') }) }}>
            <div className="min-w-60 flex-1"><Field label="اسم المحل" hint="يظهر في كشف الحساب">{(f) => <input id={f} className="input" maxLength={60} value={store} onChange={(e) => setStore(e.target.value)} />}</Field></div>
            <button type="submit" className="btn btn-pen" disabled={a.busy || store.trim() === settings.storeName}>حفظ الاسم</button>
            {a.error && <Notice tone="error" className="w-full">{a.error}</Notice>}
          </form>
        </Section>
        <Section title="تنبيه الذمم">
          <div className="space-y-4 px-6 pt-3 pb-6">
            <label className="flex min-h-12 items-center justify-between gap-4 font-medium">تمييز العملاء الذين تجاوز رصيدهم الحد
              <input type="checkbox" role="switch" className="switch" checked={settings.alertEnabled} onChange={(e) => void b.run(() => saveSettings({ alertEnabled: e.target.checked }))} />
            </label>
            {settings.alertEnabled && <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void b.run(async () => { const n = parseFils(limit); if (!n) throw new AppError('أدخل حدًا أكبر من صفر.'); await saveSettings({ alertThresholdFils: n }); toast('حُفظ حد التنبيه') }) }}>
              <div className="min-w-60 flex-1"><Field label="الحد" hint="بالدينار">{(f) => <AmountInput system id={f} label="الحد بالدينار" className="input text-right" value={limit} onChange={setLimit} />}</Field></div>
              <button type="submit" className="btn btn-pen" disabled={b.busy || parseFils(limit) === settings.alertThresholdFils}>حفظ الحد</button>
            </form>}
            {b.error && <Notice tone="error">{b.error}</Notice>}
          </div>
        </Section>
      </div>
    </Page>
  )
}
