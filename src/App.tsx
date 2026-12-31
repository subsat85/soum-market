import { CalendarDays, ChevronLeft, DatabaseBackup, FileText, History, House, Menu, NotebookPen, Package, RefreshCw, Settings as Cog, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { HashRouter, Link, MemoryRouter, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router'
import { ensureCatalog } from './data/products'
import { applyUpdate, onUpdateReady } from './pwa'
import Audit from './screens/Audit'
import Backup from './screens/Backup'
import Customers from './screens/Customers'
import Daily from './screens/Daily'
import { EditDebt, NewDebt } from './screens/DebtEntry'
import Home from './screens/Home'
import Products from './screens/Products'
import Reports from './screens/Reports'
import Settings from './screens/Settings'
import { cx, Empty, Gem, Logo, Notice, Page, ToastProvider } from './ui/kit'
import { AppStateProvider } from './ui/state'

/** Set only when building a try-out copy for a sandboxed preview page. */
const PREVIEW = import.meta.env.VITE_PREVIEW === '1'
const Router = PREVIEW ? MemoryRouter : HashRouter

export default function App() {
  const [state, setState] = useState<'loading' | 'open' | 'error'>('loading')
  useEffect(() => {
    ensureCatalog().then(() => setState('open')).catch((e) => { console.error(e); setState('error') })
    void navigator.storage?.persist?.().catch(() => {})
  }, [])

  if (state === 'loading') return null
  if (state === 'error') return <div className="mx-auto max-w-lg p-6 pt-20"><Logo className="mx-auto mb-8 w-48" /><Notice tone="error"><p className="font-semibold">تعذّر فتح قاعدة البيانات على هذا الجهاز.</p><p>أغلق وضع التصفح الخاص إن كان مفعّلًا، وتأكد من وجود مساحة كافية، ثم أعد فتح التطبيق.</p></Notice></div>
  return <AppStateProvider><ToastProvider><Router><Shell /></Router></ToastProvider></AppStateProvider>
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

/** External keyboard: "/" searches and "N" opens a new debt, whatever the keyboard language. */
function useShortcuts() {
  const nav = useNavigate()
  useEffect(() => {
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
  }, [nav])
}

function Shell() {
  useShortcuts()
  const { pathname } = useLocation()
  const [update, setUpdate] = useState(false)
  useEffect(() => onUpdateReady(() => setUpdate(true)), [])
  const entry = pathname.startsWith('/debt/')
  const inMore = ['/more', '/reports', '/products', '/audit', '/backup', '/settings'].includes(pathname)

  return (
    <div className="flex h-dvh flex-col md:flex-row">
      <div className="hidden shrink-0 py-4 ps-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[calc(env(safe-area-inset-bottom)+1rem)] md:block">
        <nav aria-label="التنقل الرئيسي" className="sheet scroll no-bar flex h-full w-25 flex-col gap-1.5 px-2.5 py-4 xl:w-58 xl:px-4">
          <Link to="/" aria-label="الرئيسية، سوم الشعبي ماركت" className="mb-4 block shrink-0 px-1 py-1.5 xl:px-4"><Logo alt="" className="mx-auto w-full" /></Link>
          <NavLink to="/debt/new" className="btn btn-pen nav-item mb-2 shrink-0 max-xl:flex-col max-xl:gap-0.5 max-xl:!px-1 max-xl:py-2 max-xl:text-[.925rem]"><NotebookPen size={23} aria-hidden />تسجيل دين</NavLink>
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cx('nav-item relative flex min-h-12 shrink-0 items-center gap-3 rounded-2xl px-4 max-xl:min-h-15 max-xl:flex-col max-xl:justify-center max-xl:gap-0.5 max-xl:px-1 max-xl:text-[.875rem]', isActive ? 'font-semibold text-pen shadow-pressed' : 'font-medium text-ink active:shadow-pressed')}>
              {({ isActive }) => <>{isActive && <span aria-hidden className="absolute inset-y-3 start-0 w-1 rounded-full bg-red" />}<n.icon size={23} className={isActive ? 'text-navy' : 'text-soft'} aria-hidden /><span className="max-xl:hidden">{n.label}</span><span className="leading-tight xl:hidden">{n.short ?? n.label}</span></>}
            </NavLink>
          ))}
        </nav>
      </div>

      <main className="relative flex min-h-0 min-w-0 flex-1 flex-col pt-[env(safe-area-inset-top)]">
        {PREVIEW && <p className="px-4 pt-3 text-center text-[.95rem] font-medium text-warn">نسخة للتجربة. لا تُدخل بيانات حقيقية. تنزيل الملفات والمشاركة وفتح PDF لا تعمل هنا.</p>}
        {update && <div className="flex items-center plate mx-5 mt-4 justify-between gap-3 py-2 ps-5 pe-2"><span className="font-medium">يتوفر تحديث للتطبيق. بياناتك لا تتأثر.</span><button type="button" className="btn btn-pen !min-h-11 !px-4" onClick={applyUpdate}><RefreshCw size={18} aria-hidden />تحديث</button></div>}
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
        <nav aria-label="التنقل" className="z-10 grid shrink-0 grid-cols-5 rounded-t-[1.8rem] bg-desk pt-1 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_18px_rgb(0_35_111/.12),inset_0_1.5px_0_#fff] md:hidden">
          <Tab to="/" label="الرئيسية" icon={House} end /><Tab to="/customers" label="العملاء" icon={Users} />
          <Link to="/debt/new" className="nav-item flex flex-col items-center justify-center py-1.5 text-[.875rem] font-semibold text-pen"><span className="btn-pen grid size-11 place-items-center rounded-2xl text-white"><NotebookPen size={22} aria-hidden /></span>دين</Link>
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
  return (
    <Page title="المزيد"><ul className="sheet divide-y divide-ruled overflow-hidden">
      {NAV.slice(3).map((n) => <li key={n.to}><Link to={n.to} className="row-tap min-h-17 px-5 text-lg font-medium"><Gem icon={n.icon} size={22} className="size-11" /><span className="flex-1">{n.label}</span><ChevronLeft size={20} className="text-soft" aria-hidden /></Link></li>)}
    </ul></Page>
  )
}
