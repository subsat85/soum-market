import { AlertTriangle, CheckCircle2, Delete, X, type LucideIcon } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import logoUrl from '../assets/brand/soum-market-logo.svg'
import { errorMessage } from '../domain/errors'
import { cleanAmountText, splitFils } from '../domain/money'

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ')

export function Money({ fils, className, unit = false }: { fils: number; className?: string; unit?: boolean }) {
  const p = splitFils(fils)
  return (
    <span className={className}>
      <span className="money">{p.sign}{p.int}<span style={{ fontSize: '.78em' }}>.{p.dec}</span></span>
      {unit && <span style={{ fontSize: '.6em' }} className="ms-1.5 font-normal text-soft">د.أ</span>}
    </span>
  )
}

/** Runs one operation at a time: extra taps while it is working are ignored. */
export function useSubmit() {
  const lock = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = useCallback(async (fn: () => Promise<void>) => {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError(null)
    try { await fn() } catch (e) { setError(errorMessage(e)) } finally { lock.current = false; setBusy(false) }
  }, [])
  return { busy, error, setError, run }
}

export function Notice({ tone = 'info', children, className }: { tone?: 'info' | 'warn' | 'error' | 'ok'; children: ReactNode; className?: string }) {
  const t = { info: 'text-ink', warn: 'text-ink', error: 'text-danger', ok: 'text-paid' }[tone]
  return (
    <div role={tone === 'error' ? 'alert' : undefined} className={cx('flex items-start gap-2.5 well px-5 py-3.5 text-[.975rem] leading-relaxed', t, className)}>
      {(tone === 'warn' || tone === 'error') && <AlertTriangle size={20} className="mt-1 shrink-0 text-danger" aria-hidden />}
      {tone === 'ok' && <CheckCircle2 size={20} className="mt-1 shrink-0" aria-hidden />}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-medium">{label}{hint && <span className="ms-2 text-[.925rem] font-normal text-soft">{hint}</span>}</label>
      {children(id)}
    </div>
  )
}

export function Modal({ title, onClose, children, footer, width, busy }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; width?: string; busy?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    const first = d.querySelector<HTMLElement>('[data-autofocus]') ?? d.querySelector<HTMLElement>('h2')
    first?.focus()
    return () => d.close()
  }, [])
  return (
    <dialog ref={ref} className="modal" aria-labelledby={titleId} style={{ '--modal-w': width } as React.CSSProperties}
      onCancel={(e) => { e.preventDefault(); if (!busy) onClose() }}>
      <header className="flex shrink-0 items-center justify-between gap-3 py-3 ps-6 pe-3">
        <h2 id={titleId} tabIndex={-1} className="text-xl font-bold outline-none">{title}</h2>
        <button type="button" onClick={onClose} disabled={busy} aria-label="إغلاق" className="grid size-12 place-items-center rounded-2xl text-soft shadow-soft active:shadow-pressed"><X size={24} /></button>
      </header>
      <div className="scroll min-h-0 flex-auto px-6 pt-3 pb-6">{children}</div>
      {footer && <footer className="flex shrink-0 flex-wrap gap-3 px-6 pt-3 pb-5">{footer}</footer>}
    </dialog>
  )
}

export function Confirm({ title, children, action, tone = 'danger', onConfirm, onClose, disabled }: {
  title: string; children: ReactNode; action: string; tone?: 'danger' | 'pen'; onConfirm: () => Promise<void>; onClose: () => void; disabled?: boolean
}) {
  const { busy, error, run } = useSubmit()
  return (
    <Modal title={title} onClose={onClose} busy={busy} width="30rem" footer={<>
      <button type="button" className={cx('btn flex-1', tone === 'danger' ? 'btn-danger' : 'btn-pen')} disabled={busy || disabled} onClick={() => run(onConfirm)}>{action}</button>
      <button type="button" className="btn btn-plain flex-1" disabled={busy} onClick={onClose}>إلغاء</button>
    </>}>
      <div className="space-y-4">{children}{error && <Notice tone="error">{error}</Notice>}</div>
    </Modal>
  )
}

export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 rounded-[1.15rem] p-1.5 shadow-pressed">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}
          className={cx('min-h-11 flex-1 rounded-[.85rem] px-3 font-medium whitespace-nowrap transition-shadow', value === o.value ? 'bg-desk font-semibold text-pen shadow-soft' : 'text-soft')}>{o.label}</button>
      ))}
    </div>
  )
}

/**
 * Amount field for touch: `inputMode="none"` keeps the large system keyboard away
 * because the on-screen keypad does the typing. A physical keyboard still works.
 */
export function AmountInput({ value, onChange, id, className, onFocus, autoFocus, label, system }: {
  value: string; onChange: (v: string) => void; id?: string; className?: string; onFocus?: () => void; autoFocus?: boolean; label: string; system?: boolean
}) {
  return (
    <input id={id} type="text" inputMode={system ? 'decimal' : 'none'} dir="ltr" autoComplete="off" autoFocus={autoFocus} enterKeyHint="done" data-autofocus={autoFocus || undefined} placeholder="0.000" aria-label={label}
      value={value} onFocus={onFocus} onChange={(e) => onChange(cleanAmountText(e.target.value))} className={cx('money', className)} />
  )
}

export function Keypad({ value, onChange, compact, keyClass }: { value: string; onChange: (v: string) => void; compact?: boolean; keyClass?: string }) {
  const press = (k: string) => onChange(k === 'del' ? value.slice(0, -1) : cleanAmountText(value + k))
  return (
    <div className="keypad grid grid-cols-3 gap-3" dir="ltr">
      {['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'].map((k) => (
        <button key={k} type="button" tabIndex={-1} aria-label={k === 'del' ? 'مسح آخر رقم' : k === '.' ? 'فاصلة عشرية' : k}
          onPointerDown={(e) => e.preventDefault()} onClick={() => press(k)}
          className={cx('grid place-items-center rounded-[1.1rem] bg-desk text-2xl shadow-soft active:shadow-pressed', keyClass ?? (compact ? 'h-11' : 'h-12'))}>
          {k === 'del' ? <Delete size={24} /> : k}
        </button>
      ))}
    </div>
  )
}

export function Page({ title, actions, children, wide }: { title: string; actions?: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <div className="scroll h-full">
      <div className={cx('mx-auto px-5 pt-6 pb-12 md:px-8 md:pt-7', wide ? 'max-w-7xl' : 'max-w-4xl')}>
        <header className="mb-5 flex min-h-12 flex-wrap items-center justify-between gap-3">
          <h1 className="text-[1.75rem] font-semibold md:text-[2rem]">{title}</h1>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </header>
        {children}
      </div>
    </div>
  )
}

export function Section({ title, aside, children, className }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('sheet overflow-hidden', className)}>
      <header className="flex min-h-14 items-center justify-between gap-3 ps-6 pe-4 pt-3"><h2 className="text-xl font-semibold">{title}</h2>{aside}</header>
      {children}
    </section>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="px-6 py-10 text-center"><p className="text-lg font-semibold">{title}</p>{children && <div className="mx-auto mt-1.5 max-w-md text-soft">{children}</div>}</div>
}

type ToastFn = (message: string) => void
const ToastContext = createContext<ToastFn>(() => {})
export const useToast = () => useContext(ToastContext)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<{ text: string; n: number } | null>(null)
  const show = useCallback<ToastFn>((text) => setMsg({ text, n: Date.now() }), [])
  useEffect(() => {
    if (!msg) return
    const t = setTimeout(() => setMsg(null), 3500)
    return () => clearTimeout(t)
  }, [msg])
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+5.25rem)] z-50 md:bottom-6 flex justify-center px-4">
        {msg && <div key={msg.n} className="flex items-center gap-2.5 rounded-full bg-navy px-6 py-3.5 font-medium text-white shadow-lg" style={{ animation: 'pop .16s ease-out' }}><CheckCircle2 size={20} aria-hidden />{msg.text}</div>}
      </div>
    </ToastContext.Provider>
  )
}

/** The official logo file, trimmed of its empty margins. Its proportions always stay 2196 x 1064. */
export function Logo({ className, alt = 'سوم الشعبي ماركت' }: { className?: string; alt?: string }) {
  return <img src={logoUrl} width={2196} height={1064} alt={alt} draggable={false} className={cx('h-auto max-w-full select-none', className)} />
}

/** An icon seated in a raised key. */
export function Gem({ icon: Icon, size = 26, className = 'size-13' }: { icon: LucideIcon; size?: number; className?: string }) {
  return <span className={cx('gem', className)}><Icon size={size} className="text-navy" aria-hidden /></span>
}

export function CountPill({ n, label }: { n: number; label?: string }) {
  return <span aria-label={label} className="grid h-7 min-w-9 place-items-center rounded-full bg-navy px-2.5 text-[.95rem] font-medium text-white">{n}</span>
}

export function Chips({ value, onChange, options, label }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; label: string }) {
  return (
    <div role="group" aria-label={label} className="no-bar flex gap-3 overflow-x-auto px-3 pt-2 pb-4 [mask-image:linear-gradient(90deg,transparent,#000_16px,#000_calc(100%-16px),transparent)]">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={(e) => { onChange(o.value); e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }) }}
          className={cx('min-h-11 shrink-0 rounded-full px-5 font-medium whitespace-nowrap', value === o.value ? 'btn-pen text-white shadow-colour' : 'bg-desk shadow-soft active:shadow-pressed')}>{o.label}</button>
      ))}
    </div>
  )
}
