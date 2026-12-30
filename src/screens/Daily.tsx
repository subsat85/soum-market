import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { db } from '../data/db'
import { addDays, dayEnd, dayKey, dayStart, formatDayLong, formatTime, isDayKey } from '../domain/dates'
import { buildDaySummary } from '../domain/statement'
import { cx, Empty, Money, Page, Section } from '../ui/kit'
import { useApp } from '../ui/state'
import { ItemList, TransactionModal, typeName } from '../ui/transactions'

const count = (n: number, one: string, two: string, few: string) => (n === 0 ? 'لا عمليات' : n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${one.replace(' واحدة', '')}`)

export default function Daily() {
  const { customers } = useApp()
  const today = dayKey(Date.now())
  const [day, setDay] = useState(today)
  const [openTx, setOpenTx] = useState<string | null>(null)
  const names = useMemo(() => new Map(customers?.map((c) => [c.id, c.name])), [customers])
  const s = useLiveQuery(async () => buildDaySummary(await db.transactions.where('occurredAt').between(dayStart(day), dayEnd(day), true, false).toArray()), [day])

  return (
    <Page title="الملخص اليومي" actions={day !== today && <button type="button" className="btn btn-plain" onClick={() => setDay(today)}>العودة إلى اليوم</button>}>
      <div className="sheet flex items-center gap-2 p-3">
        <button type="button" aria-label="اليوم السابق" className="btn btn-plain !px-3" onClick={() => setDay(addDays(day, -1))}><ChevronRight size={24} /></button>
        <label className="relative flex min-h-12 flex-1 items-center justify-center rounded-2xl text-center text-xl font-medium active:shadow-pressed">
          {formatDayLong(day)}
          <input type="date" aria-label="اختر يومًا آخر" value={day} max={today} onClick={(e) => { try { e.currentTarget.showPicker() } catch { /* the field opens its own picker */ } }} onChange={(e) => { const v = e.target.value; if (isDayKey(v)) setDay(v > today ? today : v) }} className="absolute inset-0 size-full cursor-pointer opacity-0" />
        </label>
        <button type="button" aria-label="اليوم التالي" className="btn btn-plain !px-3" disabled={day >= today} onClick={() => setDay(addDays(day, 1))}><ChevronLeft size={24} /></button>
      </div>
      {s && <>
        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <div className="sheet px-6 py-5"><p className="text-soft">الديون المسجّلة</p><p><Money fils={s.debtFils} unit className="text-[2.6rem] font-light text-debt" /></p><p className="text-soft" data-testid="debt-count">{count(s.debtCount, 'عملية واحدة', 'عمليتان', 'عمليات')}</p></div>
          <div className="sheet px-6 py-5"><p className="text-soft">الدفعات المستلمة</p><p><Money fils={s.paidFils} unit className="text-[2.6rem] font-light text-paid" /></p><p className="text-soft" data-testid="paid-count">{count(s.paidCount, 'عملية واحدة', 'عمليتان', 'عمليات')}</p></div>
        </div>
        <div className="sheet mt-6 flex flex-wrap items-baseline justify-between gap-2 px-6 py-5">
          <span>{s.netFils > 0 ? 'زادت الذمم بمقدار' : s.netFils < 0 ? 'نقصت الذمم بمقدار' : 'صافي التغيّر في الذمم'}</span>
          <Money fils={Math.abs(s.netFils)} unit className="text-3xl font-light" />
        </div>
        <Section title="العمليات" className="mt-6">
          {s.txs.length ? <ul className="divide-y divide-ruled">{s.txs.map((t) => (
            <li key={t.id}><button type="button" className="row-tap min-h-16 px-5 py-2.5" onClick={() => setOpenTx(t.id)}>
              <span className="w-20 shrink-0 text-soft">{formatTime(t.occurredAt)}</span>
              <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{names.get(t.customerId)}</span><span className="block truncate text-[.95rem] text-soft">{typeName(t)}{t.items.length > 0 && <>: <ItemList items={t.items} /></>}</span></span>
              <Money fils={t.amountFils} className={cx('shrink-0 text-xl font-bold', t.type === 'debt' ? 'text-debt' : 'text-paid')} />
            </button></li>))}</ul> : <Empty title="لا توجد عمليات في هذا اليوم" />}
        </Section>
      </>}
      {openTx && <TransactionModal txId={openTx} onClose={() => setOpenTx(null)} />}
    </Page>
  )
}
