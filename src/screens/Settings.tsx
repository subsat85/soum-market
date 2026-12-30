import { KeyRound, Lock } from 'lucide-react'
import { useEffect, useState } from 'react'
import { changePassword } from '../data/auth'
import { saveSettings } from '../data/settings'
import { AppError } from '../domain/errors'
import { filsToInput, parseFils } from '../domain/money'
import { AmountInput, Field, Modal, Notice, Page, Section, useSubmit, useToast } from '../ui/kit'
import { useApp } from '../ui/state'
import { RecoveryCode } from './Gate'

const LOCK_OPTIONS = [[1, 'بعد دقيقة'], [5, 'بعد 5 دقائق'], [15, 'بعد 15 دقيقة'], [30, 'بعد 30 دقيقة'], [0, 'لا يُقفل تلقائيًا']] as const

export default function Settings() {
  const { settings, lock } = useApp()
  const toast = useToast()
  const [store, setStore] = useState(settings.storeName)
  const [limit, setLimit] = useState(filsToInput(settings.alertThresholdFils))
  const [pass, setPass] = useState(false)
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
        <Section title="القفل وكلمة السر">
          <div className="space-y-4 px-6 pt-3 pb-6">
            <Field label="القفل التلقائي عند عدم الاستخدام">{(f) => <select id={f} className="input" value={settings.autoLockMinutes} onChange={(e) => void b.run(() => saveSettings({ autoLockMinutes: Number(e.target.value) }))}>{LOCK_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}</Field>
            <div className="flex flex-wrap gap-3">
              <button type="button" className="btn btn-plain" onClick={() => setPass(true)}><KeyRound size={20} aria-hidden />تغيير كلمة السر</button>
              <button type="button" className="btn btn-plain" onClick={lock}><Lock size={20} aria-hidden />قفل الآن</button>
            </div>
            <p className="text-[.95rem] text-soft">كلمة السر تمنع من يمسك الجهاز من فتح التطبيق. هي قفل محلي وليست حماية من خادم، والبيانات المخزنة غير مشفّرة. احمِ الجهاز نفسه برمز دخول أيضًا.</p>
          </div>
        </Section>
      </div>
      {pass && <PasswordDialog onClose={() => setPass(false)} />}
    </Page>
  )
}

function PasswordDialog({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [code, setCode] = useState<string | null>(null)
  const { busy, error, run } = useSubmit()
  if (code) return <Modal title="تغيّرت كلمة السر" onClose={() => {}} busy width="30rem"><RecoveryCode code={code} onDone={onClose} /></Modal>
  return (
    <Modal title="تغيير كلمة السر" onClose={onClose} busy={busy} width="28rem" footer={<><button type="submit" form="pass" className="btn btn-pen flex-1" disabled={busy}>{busy ? 'يجري التحقق' : 'تغيير كلمة السر'}</button><button type="button" className="btn btn-plain" disabled={busy} onClick={onClose}>إلغاء</button></>}>
      <form id="pass" className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(async () => { if (next !== again) throw new AppError('كلمتا السر الجديدتان غير متطابقتين.'); setCode(await changePassword(current, next)) }) }}>
        <Field label="كلمة السر الحالية">{(f) => <input id={f} type="password" autoComplete="current-password" data-autofocus className="input" value={current} onChange={(e) => setCurrent(e.target.value)} />}</Field>
        <Field label="كلمة السر الجديدة" hint="6 أحرف أو أرقام على الأقل">{(f) => <input id={f} type="password" autoComplete="new-password" className="input" value={next} onChange={(e) => setNext(e.target.value)} />}</Field>
        <Field label="أعد كتابة الجديدة">{(f) => <input id={f} type="password" autoComplete="new-password" className="input" value={again} onChange={(e) => setAgain(e.target.value)} />}</Field>
        {error && <Notice tone="error">{error}</Notice>}
      </form>
    </Modal>
  )
}
