import { NotebookPen, TriangleAlert } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { getLastBackupAt } from '../data/backup'
import { db } from '../data/db'
import { addDays, dayEnd, dayKey, dayStart, formatDayLong } from '../domain/dates'
import { sumFils } from '../domain/money'
import { buildDaySummary } from '../domain/statement'
import { balanceOf, isOverLimit, type Customer } from '../domain/types'
import { CustomerPicker, CustomerRow } from '../ui/customers'
import { Empty, Money, Section } from '../ui/kit'
import { byRecent, useApp } from '../ui/state'
import { PaymentModal } from '../ui/transactions'

export default function Home() {
  const { customers, settings } = useApp()
  const nav = useNavigate()
  const today = dayKey(Date.now())
  const [paying, setPaying] = useState<Customer | null>(null)
  const day = useLiveQuery(async () => buildDaySummary(await db.transactions.where('occurredAt').between(dayStart(today), dayEnd(today), true, false).toArray()), [today])
  const lastBackup = useLiveQuery(getLastBackupAt)
  const all = customers ?? []
  const active = useMemo(() => all.filter((c) => c.archivedAt === null), [all])
  const total = sumFils(all.map(balanceOf))
  const top = useMemo(() => active.filter((c) => balanceOf(c) > 0).sort((a, b) => balanceOf(b) - balanceOf(a)).slice(0, 6), [active])
  const recent = useMemo(() => [...active].sort(byRecent).slice(0, 6), [active])
  const over = active.filter((c) => isOverLimit(c, settings)).length
  const oldest = all.length ? Math.min(...all.map((c) => c.createdAt)) : Date.now()
  const needsBackup = lastBackup !== undefined && all.length > 0 && dayKey(lastBackup ?? oldest) <= addDays(today, -7)

  const actions = (c: Customer) => (
    <span className="flex shrink-0 gap-2 pe-3 max-md:hidden">
      <Link to={`/debt/new?customer=${c.id}`} className="btn btn-plain !px-3.5 !text-debt">دين</Link>
      <button type="button" className="btn btn-plain !px-3.5 !text-paid" disabled={balanceOf(c) === 0} onClick={() => setPaying(c)}>دفعة</button>
    </span>
  )

  return (
    <div className="scroll h-full">
      <div className="mx-auto max-w-7xl px-4 pt-5 pb-10 md:px-6 md:pt-6">
        <h1 className="mb-4 text-lg font-medium text-soft">{formatDayLong(today)}</h1>
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-6">
          <CustomerPicker large onPick={(c) => nav(`/customers/${c.id}`)} renderTrailing={actions} emptyList={
            customers && !active.length ? <div className="sheet mt-3"><Empty title="ابدأ بإضافة أول عميل">اكتب اسمه في خانة البحث، ثم اختر «إضافة كعميل جديد».</Empty></div> : <></>} />
          <Link to="/debt/new" className="btn btn-pen order-first min-h-16 text-xl lg:order-none"><NotebookPen size={26} aria-hidden />تسجيل دين جديد</Link>
        </div>

        {(over > 0 || needsBackup) && (
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            {over > 0 && <Link to="/customers?filter=over" className="flex min-h-14 items-center gap-2.5 rounded-xl bg-warn-wash px-4 font-medium text-warn"><TriangleAlert size={20} aria-hidden /><span>{over === 1 ? 'عميل واحد تجاوز' : over === 2 ? 'عميلان تجاوزا' : `${over} ${over <= 10 ? 'عملاء تجاوزوا' : 'عميلًا تجاوزوا'}`} حد <Money fils={settings.alertThresholdFils} /> د.أ</span></Link>}
            {needsBackup && <Link to="/backup" className="flex min-h-14 items-center rounded-xl bg-pen-wash px-4 py-2 font-medium"><span>{lastBackup ? 'مرّ أسبوع أو أكثر على آخر نسخة احتياطية.' : 'لم تصدّر نسخة احتياطية بعد.'} <span className="font-semibold text-pen underline underline-offset-4">صدّر نسخة الآن</span></span></Link>}
          </div>
        )}

        <dl className="sheet mt-4 grid divide-ruled max-md:divide-y md:grid-cols-[1.35fr_1fr_1fr] md:divide-x">
          <Link to="/customers?filter=debt" className="block px-5 py-4"><dt className="text-soft">إجمالي الذمم المستحقة</dt><dd><Money fils={total} unit className="text-[2rem] leading-tight font-bold" /></dd></Link>
          <Link to="/daily" className="flex items-baseline justify-between px-5 py-3.5 md:block md:py-4"><dt className="text-soft">ديون اليوم</dt><dd><Money fils={day?.debtFils ?? 0} unit className="text-2xl font-bold text-debt" /></dd></Link>
          <Link to="/daily" className="flex items-baseline justify-between px-5 py-3.5 md:block md:py-4"><dt className="text-soft">دفعات اليوم</dt><dd><Money fils={day?.paidFils ?? 0} unit className="text-2xl font-bold text-paid" /></dd></Link>
        </dl>

        {customers && active.length > 0 && (
          <div className="mt-4 grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:mt-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-6">
            <Section title="الأعلى ذممًا" aside={<Link to="/customers?filter=debt" className="btn btn-quiet !px-3">عرض الكل</Link>}>
              {top.length ? (
                <table className="w-full">
                  <thead><tr className="text-[.95rem] text-soft"><th className="py-2 ps-5 text-right font-medium">العميل</th><th className="px-2 text-left font-medium max-md:hidden">الديون</th><th className="px-2 text-left font-medium max-md:hidden">الدفعات</th><th className="pe-5 text-left font-medium">المتبقي</th></tr></thead>
                  <tbody className="divide-y divide-ruled border-t border-ruled">
                    {top.map((c) => (
                      <tr key={c.id} onClick={() => nav(`/customers/${c.id}`)} className="h-15 cursor-pointer active:bg-pen-wash">
                        <th scope="row" className="py-2 ps-5 text-right"><Link to={`/customers/${c.id}`} className="font-semibold">{c.name}</Link><span className="block text-[.95rem] font-normal text-soft md:hidden">ديون <Money fils={c.totalDebtFils} />، دفعات <Money fils={c.totalPaidFils} /></span></th>
                        <td className="px-2 text-left max-md:hidden"><Money fils={c.totalDebtFils} /></td>
                        <td className="px-2 text-left max-md:hidden"><Money fils={c.totalPaidFils} /></td>
                        <td className="pe-5 text-left"><Money fils={balanceOf(c)} className="text-lg font-bold" /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <Empty title="لا ذمم مستحقة على أي عميل" />}
            </Section>
            <Section title="آخر العملاء" aside={<Link to="/customers" className="btn btn-quiet !px-3">كل العملاء</Link>}>
              <ul className="divide-y divide-ruled">{recent.map((c) => <li key={c.id}><CustomerRow c={c} onSelect={() => nav(`/customers/${c.id}`)} /></li>)}</ul>
            </Section>
          </div>
        )}
        {paying && <PaymentModal customer={paying} onClose={() => setPaying(null)} />}
      </div>
    </div>
  )
}
