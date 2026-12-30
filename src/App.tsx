import { CalendarDays, ChevronLeft, DatabaseBackup, FileText, History, House, Lock, Menu, NotebookPen, Package, RefreshCw, Settings as Cog, Users } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { HashRouter, Link, MemoryRouter, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router'
import { getAuth } from './data/auth'
import { applyUpdate, onUpdateReady } from './pwa'
import Audit from './screens/Audit'
import Backup from './screens/Backup'
import Customers from './screens/Customers'
import Daily from './screens/Daily'
import { EditDebt, NewDebt } from './screens/DebtEntry'
import { LockScreen, Setup } from './screens/Gate'
import Home from './screens/Home'
import Products from './screens/Products'
import Reports from './screens/Reports'
import Settings from './screens/Settings'
import { cx, Empty, Notice, Page, ToastProvider } from './ui/kit'
import { AppStateProvider, useApp } from './ui/state'

/** Set only when building a try-out copy for a sandboxed preview page. */
const PREVIEW = import.meta.env.VITE_PREVIEW === '1'
const Router = PREVIEW ? MemoryRouter : HashRouter

export default function App() {
  const [gate, setGate] = useState<'loading' | 'setup' | 'locked' | 'open' | 'error'>('loading')
  const [entered, setEntered] = useState(false)
  useEffect(() => { getAuth().then((a) => setGate(a ? 'locked' : 'setup')).catch((e) => { console.error(e); setGate('error') }) }, [])
  const enter = () => { setEntered(true); setGate('open'); void navigator.storage?.persist?.().catch(() => {}) }
  const lock = useCallback(() => setGate('locked'), [])

  if (gate === 'loading') return null
  if (gate === 'error') return <div className="mx-auto max-w-lg p-6 pt-20"><Notice tone="error"><p className="font-semibold">تعذّر فتح قاعدة البيانات على هذا الجهاز.</p><p>أغلق وضع التصفح الخاص إن كان مفعّلًا، وتأكد من وجود مساحة كافية، ثم أعد فتح التطبيق.</p></Notice></div>
  return (
    <>
      {gate === 'setup' && <Setup onDone={enter} />}
      {gate === 'locked' && <LockScreen onUnlock={enter} />}
      {/* Kept mounted but hidden while locked, so a half-written entry is not lost. */}
      {entered && (
        <div className="h-full" hidden={gate !== 'open'}>
          <AppStateProvider lock={lock}><ToastProvider><Router><Shell active={gate === 'open'} /></Router></ToastProvider></AppStateProvider>
        </div>
      )}
    </>
  )
}

const NAV = [
  { to: '/', label: 'الرئيسية', icon: House, end: true },
  { to: '/customers', label: 'العملاء', icon: Users },
  { to: '/daily', label: 'الملخص اليومي', short: 'الملخص', icon: CalendarDays },
  { to: '/reports', label: 'كشوفات الحساب', short: 'الكشوفات', icon: FileText },
  { to: '/products', label: 'المنتجات', icon: Package },
  { to: '/audit', label: 'سجل التعديلات', short: 'التعديلات', icon: History },
  { to: '/backup', label: 'النسخ الاحتياطي', short: 'النسخ', icon: DatabaseBackup },
  { to: '/settings', label: 'الإعدادات', icon: Cog },
]

function useAutoLock(active: boolean) {
  const { settings, lock } = useApp()
  const last = useRef(Date.now())
  useEffect(() => {
    if (!active || !settings.autoLockMinutes) return
    last.current = Date.now()
    const touch = () => { last.current = Date.now() }
    const check = () => { if (Date.now() - last.current >= settings.autoLockMinutes * 60_000) lock() }
    const visible = () => { if (document.visibilityState === 'visible') check() }
    const t = setInterval(check, 5000)
    for (const e of ['pointerdown', 'keydown']) window.addEventListener(e, touch, { passive: true, capture: true })
    window.addEventListener('scroll', touch, { passive: true, capture: true })
    document.addEventListener('visibilitychange', visible)
    return () => { clearInterval(t); for (const e of ['pointerdown', 'keydown', 'scroll']) window.removeEventListener(e, touch, { capture: true }); document.removeEventListener('visibilitychange', visible) }
  }, [active, settings.autoLockMinutes, lock])
}

/** External keyboard: "/" searches and "N" opens a new debt, whatever the keyboard language. */
function useShortcuts(active: boolean) {
  const nav = useNavigate()
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || document.querySelector('dialog[open]')) return
      if (e.code === 'Slash') {
        e.preventDefault()
        const field = Array.from(document.querySelectorAll<HTMLInputElement>('[data-search]')).find((x) => x.offsetParent)
        if (field) field.focus()
        else { nav('/'); setTimeout(() => document.querySelector<HTMLInputElement>('[data-search]')?.focus(), 50) }
      } else if (e.code === 'KeyN') { e.preventDefault(); nav('/debt/new') }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, nav])
}

function Shell({ active }: { active: boolean }) {
  useAutoLock(active)
  useShortcuts(active)
  const { settings, lock } = useApp()
  const { pathname } = useLocation()
  const [update, setUpdate] = useState(false)
  useEffect(() => onUpdateReady(() => setUpdate(true)), [])
  const entry = pathname.startsWith('/debt/')
  const inMore = ['/more', '/reports', '/products', '/audit', '/backup', '/settings'].includes(pathname)

  return (
    <div className="flex h-dvh flex-col md:flex-row">
      <nav aria-label="التنقل الرئيسي" className="scroll hidden shrink-0 flex-col bg-binding px-2 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-[calc(env(safe-area-inset-bottom)+0.75rem)] text-white md:flex md:w-24 xl:w-60 xl:px-3">
        <Link to="/" aria-label="دفتر الذمم، الرئيسية" className="mb-3 block rounded-lg bg-sheet p-1 text-center text-ink xl:mb-4 xl:p-1.5">
          <span className="block rounded border-2 border-debt/60 px-1 py-1.5 leading-tight font-bold max-xl:text-[.95rem] xl:py-2.5"><span className="xl:text-xl">دفتر الذمم</span>{settings.storeName && <span className="mt-0.5 block truncate text-[.925rem] font-medium text-soft max-xl:hidden">{settings.storeName}</span>}</span>
        </Link>
        <NavLink to="/debt/new" className={({ isActive }) => cx('nav-item mb-2 flex min-h-13 items-center justify-center gap-2 rounded-xl font-semibold max-xl:flex-col max-xl:gap-0.5 max-xl:py-2 max-xl:text-[.925rem]', isActive ? 'bg-sheet text-pen' : 'bg-white/14 active:bg-white/25')}><NotebookPen size={22} aria-hidden />تسجيل دين</NavLink>
        <ul className="flex flex-1 flex-col gap-1">
          {NAV.map((n) => (
            <li key={n.to}><NavLink to={n.to} end={n.end} className={({ isActive }) => cx('nav-item flex min-h-12 items-center gap-3 rounded-xl px-3 font-medium max-xl:min-h-15 max-xl:flex-col max-xl:justify-center max-xl:gap-0.5 max-xl:px-1 max-xl:text-[.875rem]', isActive ? 'bg-white font-semibold text-pen' : 'text-white/88 active:bg-white/14')}>
              <n.icon size={22} aria-hidden /><span className="max-xl:hidden">{n.label}</span><span className="leading-tight xl:hidden">{n.short ?? n.label}</span>
            </NavLink></li>
          ))}
        </ul>
        <button type="button" onClick={lock} className="nav-item mt-2 flex min-h-12 items-center gap-3 rounded-xl px-3 font-medium text-white/88 active:bg-white/14 max-xl:flex-col max-xl:justify-center max-xl:gap-0.5 max-xl:py-1.5 max-xl:text-[.875rem]"><Lock size={22} aria-hidden />قفل</button>
      </nav>

      <main className="relative flex min-h-0 min-w-0 flex-1 flex-col pt-[env(safe-area-inset-top)]">
        {PREVIEW && <p className="border-b border-ruled bg-warn-wash px-4 py-2 text-center text-[.95rem] font-medium text-warn">نسخة للتجربة. لا تُدخل بيانات حقيقية. تنزيل الملفات والمشاركة وفتح PDF لا تعمل هنا.</p>}
        {update && <div className="flex items-center justify-between gap-3 border-b border-ruled bg-pen-wash px-5 py-2"><span className="font-medium">يتوفر تحديث للتطبيق. بياناتك لا تتأثر.</span><button type="button" className="btn btn-pen !min-h-11 !px-4" onClick={applyUpdate}><RefreshCw size={18} aria-hidden />تحديث</button></div>}
        <div className="min-h-0 flex-1">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/customers" element={<Customers />} />
            <Route path="/customers/:id" element={<Customers />} />
            <Route path="/debt/new" element={<NewDebt />} />
            <Route path="/debt/:txId/edit" element={<EditDebt />} />
            <Route path="/daily" element={<Daily />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/products" element={<Products />} />
            <Route path="/audit" element={<Audit />} />
            <Route path="/backup" element={<Backup />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/more" element={<More />} />
            <Route path="*" element={<div className="grid h-full place-items-center"><Empty title="الصفحة غير موجودة"><Link to="/" className="btn btn-pen mt-3">العودة إلى الرئيسية</Link></Empty></div>} />
          </Routes>
        </div>
      </main>

      {!entry && (
        <nav aria-label="التنقل" className="grid shrink-0 grid-cols-5 border-t border-ruled bg-sheet pb-[env(safe-area-inset-bottom)] md:hidden">
          <Tab to="/" label="الرئيسية" icon={House} end /><Tab to="/customers" label="العملاء" icon={Users} />
          <Link to="/debt/new" className="nav-item flex flex-col items-center justify-center py-1.5 text-[.875rem] font-semibold text-pen"><span className="grid size-10 place-items-center rounded-xl bg-pen text-white"><NotebookPen size={22} aria-hidden /></span>دين</Link>
          <Tab to="/daily" label="الملخص" icon={CalendarDays} /><Tab to="/more" label="المزيد" icon={Menu} on={inMore} />
        </nav>
      )}
    </div>
  )
}

function Tab({ to, label, icon: Icon, end, on }: { to: string; label: string; icon: typeof House; end?: boolean; on?: boolean }) {
  return <NavLink to={to} end={end} className={({ isActive }) => cx('nav-item flex min-h-16 flex-col items-center justify-center gap-0.5 text-[.875rem]', isActive || on ? 'font-semibold text-pen' : 'text-soft')}><Icon size={24} aria-hidden />{label}</NavLink>
}

function More() {
  const { lock } = useApp()
  return (
    <Page title="المزيد"><ul className="sheet divide-y divide-ruled overflow-hidden">
      {NAV.slice(3).map((n) => <li key={n.to}><Link to={n.to} className="row-tap min-h-15 px-5 text-lg font-medium"><n.icon size={24} className="text-pen" aria-hidden /><span className="flex-1">{n.label}</span><ChevronLeft size={20} className="text-soft" aria-hidden /></Link></li>)}
      <li><button type="button" onClick={lock} className="row-tap min-h-15 px-5 text-lg font-medium"><Lock size={24} className="text-pen" aria-hidden />قفل التطبيق</button></li>
    </ul></Page>
  )
}
