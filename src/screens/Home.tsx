import { ChevronLeft, DatabaseBackup, Package, TriangleAlert, UserPlus } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { getLastBackupAt } from '../data/backup'
import { db } from '../data/db'
import { addDays, dayEnd, dayKey, dayStart, formatDayLong } from '../domain/dates'
import { formatFils, sumFils } from '../domain/money'
import { buildDaySummary } from '../domain/statement'
import { balanceOf, isOverLimit, type Customer } from '../domain/types'
import { CustomerForm, CustomerPicker, CustomerRow } from '../ui/customers'
import { cx, Empty, Gem, Money, Section, useToast } from '../ui/kit'
import { byRecent, useApp } from '../ui/state'
import { PaymentModal } from '../ui/transactions'

export default function Home() {
  const { customers, settings } = useApp()
  const nav = useNavigate()
  const toast = useToast()
  const today = dayKey(Date.now())
  const [paying, setPaying] = useState<Customer | null>(null)
  const [adding, setAdding] = useState(false)
  const day = useLiveQuery(async () => buildDaySummary(await db.transactions.where('occurredAt').between(dayStart(today), dayEnd(today), true, false).toArray()), [today])
  const lastBackup = useLiveQuery(getLastBackupAt)
  const all = customers ?? []
  const active = useMemo(() => all.filter((c) => c.archivedAt === null), [all])
  const total = sumFils(all.map(balanceOf))
  const top = useMemo(() => active.filter((c) => balanceOf(c) > 0).sort((a, b) => balanceOf(b) - balanceOf(a)).slice(0, 5), [active])
  const recent = useMemo(() => [...active].sort(byRecent).slice(0, 5), [active])
  const over = active.filter((c) => isOverLimit(c, settings)).length
  const oldest = all.length ? Math.min(...all.map((c) => c.createdAt)) : Date.now()
  const needsBackup = lastBackup !== undefined && all.length > 0 && dayKey(lastBackup ?? oldest) <= addDays(today, -7)

  const actions = (c: Customer) => (
    <span className="flex shrink-0 gap-3 pe-4 max-md:hidden">
      <Link to={`/debt/new?customer=${c.id}`} className="btn btn-plain !min-h-11 !px-4 !text-debt">دين</Link>
      <button type="button" className="btn btn-plain !min-h-11 !px-4 !text-paid" disabled={balanceOf(c) === 0} onClick={() => setPaying(c)}>دفعة</button>
    </span>
  )
  const tile = 'sheet nav-item flex min-h-32 flex-col items-center justify-center gap-2.5 p-4 text-lg max-md:order-first md:min-h-38 md:gap-3 md:text-xl font-medium active:shadow-pressed'

  return (
    <div className="scroll h-full">
      <div className="mx-auto max-w-7xl px-5 pt-6 pb-12 md:px-8 md:pt-7">
        <h1 className="mb-3 ps-1 text-lg text-soft">{formatDayLong(today)}</h1>
        <CustomerPicker large onPick={(c) => nav(`/customers/${c.id}`)} renderTrailing={actions} emptyList={<></>} />

        <div className="mt-7 grid grid-cols-2 gap-6 lg:grid-cols-[minmax(0,1fr)_15rem] lg:gap-7">
          <Link to="/daily" aria-label="الملخص اليومي" className="sheet col-span-2 flex items-center gap-7 p-6 active:shadow-pressed max-md:flex-col lg:col-span-1 lg:row-span-2 lg:gap-9 lg:px-9">
            <span className="disc grid size-48 md:size-60 shrink-0 place-items-center text-center lg:size-66">
              <span>
                <span className="block text-soft">إجمالي الذمم</span>
                <Money fils={total} className={cx('block leading-tight font-light', formatFils(total).length > 9 ? 'text-[2.1rem]' : 'text-[2.9rem]')} />
                <span className="block text-soft">دينار</span>
              </span>
            </span>
            <span className="grid min-w-0 flex-1 gap-5 max-md:w-full">
              <span className="plate block px-6 py-4"><span className="block text-soft">ديون اليوم</span><Money fils={day?.debtFils ?? 0} unit className="text-[2.1rem] leading-tight font-light text-debt" /></span>
              <span className="plate block px-6 py-4"><span className="block text-soft">دفعات اليوم</span><Money fils={day?.paidFils ?? 0} unit className="text-[2.1rem] leading-tight font-light text-paid" /></span>
            </span>
          </Link>
          <button type="button" onClick={() => setAdding(true)} className={tile}><Gem icon={UserPlus} size={34} className="size-15 md:size-18" />إضافة عميل</button>
          <Link to="/products" className={tile}><Gem icon={Package} size={34} className="size-15 md:size-18" />المنتجات</Link>
        </div>

        {(over > 0 || needsBackup) && (
          <div className="mt-7 grid gap-4 lg:grid-cols-2">
            {over > 0 && <Link to="/customers?filter=over" className="plate flex min-h-15 items-center gap-3 px-5 font-medium text-warn active:shadow-pressed"><TriangleAlert size={22} aria-hidden /><span className="flex-1">{over === 1 ? 'عميل واحد تجاوز' : over === 2 ? 'عميلان تجاوزا' : `${over} ${over <= 10 ? 'عملاء تجاوزوا' : 'عميلًا تجاوزوا'}`} حد <Money fils={settings.alertThresholdFils} /> د.أ</span><ChevronLeft size={20} aria-hidden /></Link>}
            {needsBackup && <Link to="/backup" className="plate flex min-h-15 items-center gap-3 px-5 py-2 font-medium active:shadow-pressed"><DatabaseBackup size={22} className="shrink-0 text-soft" aria-hidden /><span className="flex-1">{lastBackup ? 'مرّ أسبوع على آخر نسخة احتياطية' : 'لم تصدّر نسخة احتياطية بعد'}</span><ChevronLeft size={20} aria-hidden /></Link>}
          </div>
        )}

        {active.length > 0 && (
          <div className="mt-7 grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-2 lg:gap-7">
            <Section title="الأعلى ذممًا" aside={<Link to="/customers?filter=debt" className="btn btn-quiet !min-h-11 !px-3">عرض الكل</Link>}>
              {top.length ? <ul className="pb-3">{top.map((c) => (
                <li key={c.id}><Link to={`/customers/${c.id}`} className="block px-6 py-3 active:shadow-pressed">
                  <span className="flex items-baseline justify-between gap-3"><span className="truncate text-lg font-medium">{c.name}</span><Money fils={balanceOf(c)} className="text-[1.35rem] font-medium" /></span>
                  <span className="track my-1.5 block"><span style={{ width: `${Math.max(4, (balanceOf(c) / balanceOf(top[0])) * 100)}%` }} /></span>
                  <span className="flex flex-wrap gap-x-5 text-[.95rem] text-soft"><span>الديون <Money fils={c.totalDebtFils} /></span><span>الدفعات <Money fils={c.totalPaidFils} /></span></span>
                </Link></li>
              ))}</ul> : <Empty title="لا ذمم مستحقة على أي عميل" />}
            </Section>
            <Section title="آخر العملاء" aside={<Link to="/customers" className="btn btn-quiet !min-h-11 !px-3">كل العملاء</Link>}>
              <ul className="divide-y divide-ruled pb-3">{recent.map((c) => <li key={c.id}><CustomerRow c={c} onSelect={() => nav(`/customers/${c.id}`)} /></li>)}</ul>
            </Section>
          </div>
        )}
        {paying && <PaymentModal customer={paying} onClose={() => setPaying(null)} />}
        {adding && <CustomerForm onClose={() => setAdding(false)} onSaved={(c) => { setAdding(false); toast(`أُضيف ${c.name}`); nav(`/customers/${c.id}`) }} />}
      </div>
    </div>
  )
}
