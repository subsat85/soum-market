import { useEffect, useRef, useState, type ReactNode } from 'react'
import { resetWithRecovery, setupPassword, verifyPassword } from '../data/auth'
import { saveSettings } from '../data/settings'
import { AppError } from '../domain/errors'
import { Field, Notice, useSubmit } from '../ui/kit'

/** Full-screen dialog, so nothing behind it can be reached while the app is locked. */
function Cover({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    const open = () => { if (!d.open) d.showModal(); d.querySelector<HTMLElement>('[data-autofocus]')?.focus() }
    open()
    d.addEventListener('close', open)
    return () => { d.removeEventListener('close', open); d.close() }
  }, [])
  return (
    <dialog ref={ref} className="lock scroll" aria-label="دفتر الذمم" onCancel={(e) => e.preventDefault()}>
      <div className="grid min-h-full place-items-center px-4 py-8">
        <div className="w-full max-w-md">
          <div className="mx-auto mb-6 w-64 rounded-lg bg-sheet p-1.5 text-center text-ink">
            <div className="rounded border-2 border-debt/60 px-4 py-3"><p className="text-2xl font-bold">دفتر الذمم</p></div>
          </div>
          <div className="rounded-2xl bg-sheet p-6 text-ink">{children}</div>
        </div>
      </div>
    </dialog>
  )
}

export function RecoveryCode({ code, onDone }: { code: string; onDone: () => void }) {
  const [saved, setSaved] = useState(false)
  return (
    <div className="space-y-4">
      <div><h2 className="text-xl font-bold">احفظ رمز الاسترداد</h2><p className="mt-1 text-soft">إذا نسيت كلمة السر، فهذا الرمز هو الطريقة الوحيدة للدخول. لن يظهر مرة أخرى.</p></div>
      <p dir="ltr" data-testid="recovery-code" className="rounded-xl bg-desk px-2 py-4 text-center text-[1.35rem] font-bold tracking-wide select-all">{code}</p>
      <p className="text-soft">اكتبه على ورقة واحفظها في مكان آمن بعيدًا عن الجهاز.</p>
      <label className="flex min-h-12 items-center gap-3 font-medium"><input type="checkbox" className="size-6 accent-pen" checked={saved} onChange={(e) => setSaved(e.target.checked)} />كتبت الرمز وحفظته</label>
      <button type="button" className="btn btn-pen w-full" disabled={!saved} onClick={onDone}>متابعة</button>
    </div>
  )
}

const standalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
const appleTouch = () => /iPad|iPhone/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

export function Setup({ onDone }: { onDone: () => void }) {
  const [store, setStore] = useState('')
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [code, setCode] = useState<string | null>(null)
  const { busy, error, run } = useSubmit()
  if (code) return <Cover><RecoveryCode code={code} onDone={onDone} /></Cover>
  return (
    <Cover>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(async () => {
        if (a !== b) throw new AppError('كلمتا السر غير متطابقتين.')
        const c = await setupPassword(a)
        if (store.trim()) await saveSettings({ storeName: store })
        setCode(c)
      }) }}>
        <div><h1 className="text-xl font-bold">تجهيز الدفتر</h1><p className="mt-1 text-soft">اختر كلمة سر لفتح التطبيق على هذا الجهاز.</p></div>
        {appleTouch() && !standalone() && <Notice>قبل البدء: من زر المشاركة في Safari اختر «إضافة إلى الشاشة الرئيسية» وافتح التطبيق من أيقونته. بيانات الأيقونة منفصلة عن بيانات Safari، فابدأ من المكان الذي ستستخدمه دائمًا.</Notice>}
        <Field label="اسم المحل" hint="اختياري">{(f) => <input id={f} className="input" maxLength={60} value={store} onChange={(e) => setStore(e.target.value)} />}</Field>
        <Field label="كلمة السر" hint="6 أحرف أو أرقام على الأقل">{(f) => <input id={f} type="password" autoComplete="new-password" className="input" value={a} onChange={(e) => setA(e.target.value)} />}</Field>
        <Field label="أعد كتابة كلمة السر">{(f) => <input id={f} type="password" autoComplete="new-password" className="input" value={b} onChange={(e) => setB(e.target.value)} />}</Field>
        {error && <Notice tone="error">{error}</Notice>}
        <button type="submit" className="btn btn-pen w-full" disabled={busy || !a || !b}>{busy ? 'يجري الحفظ' : 'متابعة'}</button>
        <p className="text-[.95rem] text-soft">بياناتك تبقى على هذا الجهاز فقط. مسح بيانات Safari يحذفها، لذلك صدّر نسخة احتياطية بانتظام.</p>
      </form>
    </Cover>
  )
}

export function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const [password, setPassword] = useState('')
  const [fails, setFails] = useState(0)
  const [wait, setWait] = useState(0)
  const [forgot, setForgot] = useState(false)
  const { busy, error, run } = useSubmit()
  useEffect(() => { if (!wait) return; const t = setTimeout(() => setWait((w) => w - 1), 1000); return () => clearTimeout(t) }, [wait])
  if (forgot) return <Forgot onBack={() => setForgot(false)} onDone={onUnlock} />
  return (
    <Cover>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!wait) void run(async () => {
        if (await verifyPassword(password)) { onUnlock(); return }
        const n = fails + 1
        setFails(n); setPassword('')
        if (n % 5 === 0) setWait(30)
        throw new AppError('كلمة السر غير صحيحة.')
      }) }}>
        <Field label="كلمة السر">{(f) => <input id={f} type="password" autoComplete="current-password" data-autofocus className="input text-center" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
        {wait > 0 ? <Notice tone="warn">محاولات كثيرة. أعد المحاولة بعد {wait} ثانية.</Notice> : error && <Notice tone="error">{error}</Notice>}
        <button type="submit" className="btn btn-pen w-full" disabled={busy || wait > 0 || !password}>{busy ? 'يجري التحقق' : 'فتح الدفتر'}</button>
        <button type="button" className="btn btn-quiet w-full" onClick={() => setForgot(true)}>نسيت كلمة السر</button>
      </form>
    </Cover>
  )
}

function Forgot({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const [code, setCode] = useState('')
  const [next, setNext] = useState('')
  const [fresh, setFresh] = useState<string | null>(null)
  const { busy, error, run } = useSubmit()
  if (fresh) return <Cover><RecoveryCode code={fresh} onDone={onDone} /></Cover>
  return (
    <Cover>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(async () => setFresh(await resetWithRecovery(code, next))) }}>
        <div><h1 className="text-xl font-bold">استرداد الدخول</h1><p className="mt-1 text-soft">أدخل رمز الاسترداد الذي حفظته عند تجهيز التطبيق.</p></div>
        <Field label="رمز الاسترداد">{(f) => <input id={f} dir="ltr" data-autofocus autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} className="input text-center" placeholder="XXXX-XXXX-XXXX-XXXX" value={code} onChange={(e) => setCode(e.target.value)} />}</Field>
        <Field label="كلمة سر جديدة" hint="6 أحرف أو أرقام على الأقل">{(f) => <input id={f} type="password" autoComplete="new-password" className="input" value={next} onChange={(e) => setNext(e.target.value)} />}</Field>
        {error && <Notice tone="error">{error}</Notice>}
        <button type="submit" className="btn btn-pen w-full" disabled={busy || !code || !next}>{busy ? 'يجري التحقق' : 'تعيين كلمة السر'}</button>
        <button type="button" className="btn btn-quiet w-full" onClick={onBack}>رجوع</button>
      </form>
    </Cover>
  )
}
