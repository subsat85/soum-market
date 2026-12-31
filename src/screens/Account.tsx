import { Archive, ChevronRight, FileText, HandCoins, NotebookPen, Pencil, Phone, RotateCcw } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { markViewed, removeCustomer, unarchiveCustomer } from '../data/customers'
import { db } from '../data/db'
import { dayKey, formatTime, relativeDay } from '../domain/dates'
import { byTime } from '../domain/statement'
import { balanceOf, isOverLimit } from '../domain/types'
import { CustomerForm } from '../ui/customers'
import { Confirm, cx, Empty, Money, Notice, useToast } from '../ui/kit'
import { useApp } from '../ui/state'
import { ItemList, PaymentModal, TransactionModal, typeName } from '../ui/transactions'

const PAGE = 50

export default function Account({ id }: { id: string }) {
  const { settings } = useApp()
  const nav = useNavigate()
  const toast = useToast()
  const [dialog, setDialog] = useState<'pay' | 'edit' | 'remove' | null>(null)
  const [openTx, setOpenTx] = useState<string | null>(null)
  const [showDeleted, setShowDeleted] = useState(false)
  const [limit, setLimit] = useState(PAGE)
  const data = useLiveQuery(async () => ({ customer: await db.customers.get(id), txs: await db.transactions.where('customerId').equals(id).toArray() }), [id])
  useEffect(() => { void markViewed(id) }, [id])

  const txs = useMemo(() => (data?.txs ?? []).filter((t) => showDeleted || t.deletedAt === null).sort((a, b) => byTime(b, a)), [data, showDeleted])
  if (!data) return null
  const { customer: c } = data
  if (!c) return <div className="grid h-full place-items-center"><Empty title="هذا العميل غير موجود"><Link to="/customers" className="btn btn-pen mt-3">العودة إلى العملاء</Link></Empty></div>

  const balance = balanceOf(c)
  const deletedCount = data.txs.filter((t) => t.deletedAt !== null).length
  const over = isOverLimit(c, settings)
  const archived = c.archivedAt !== null

  return (
    <div className="scroll h-full">
      <div className="mx-auto max-w-4xl px-5 pt-5 pb-12 md:px-8">
        <Link to="/customers" className="btn btn-quiet -ms-3 !px-3 lg:!hidden"><ChevronRight size={22} aria-hidden />العملاء</Link>
        <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <h1 className="text-[2rem] leading-snug font-semibold break-words">{c.name}</h1>
            {c.phone ? <a href={`tel:${c.phone.replace(/[^\d+]/g, '')}`} className="inline-flex min-h-11 items-center gap-2 text-soft"><Phone size={18} aria-hidden /><span dir="ltr">{c.phone}</span></a> : <p className="py-1.5 text-soft">بدون رقم هاتف</p>}
          </div>
          <div className="flex gap-2">
            <button type="button" className="btn btn-plain !px-4" onClick={() => setDialog('edit')}><Pencil size={18} aria-hidden />تعديل</button>
            {archived
              ? <button type="button" className="btn btn-plain !px-4" onClick={() => unarchiveCustomer(id).then(() => toast('عاد العميل إلى القائمة'))}><RotateCcw size={18} aria-hidden />إعادة إلى القائمة</button>
              : <button type="button" className="btn btn-plain !px-4" onClick={() => setDialog('remove')}><Archive size={18} aria-hidden />حذف</button>}
          </div>
        </header>

        {archived && <Notice tone="warn" className="mt-3">هذا العميل مؤرشف. سجلاته محفوظة، ولا يمكن تسجيل عمليات جديدة له قبل إعادته إلى القائمة.</Notice>}

        <div className="sheet mt-4 p-6">
          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
            <div>
              <p className="text-soft">الرصيد المتبقي</p>
              <p data-testid="balance"><Money fils={balance} unit className={cx('text-[3.4rem] leading-tight font-light md:text-[4.2rem]', balance === 0 ? 'text-paid' : 'text-ink')} /></p>
            </div>
            <dl className="flex gap-8 pb-1.5">
              <div><dt className="text-soft">مجموع الديون</dt><dd><Money fils={c.totalDebtFils} className="text-2xl font-normal text-debt" /></dd></div>
              <div><dt className="text-soft">مجموع الدفعات</dt><dd><Money fils={c.totalPaidFils} className="text-2xl font-normal text-paid" /></dd></div>
            </dl>
          </div>
          {over && <Notice tone="warn" className="mt-3">الرصيد أعلى من حد التنبيه (<Money fils={settings.alertThresholdFils} /> د.أ).</Notice>}
          <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-3">
            <button type="button" className="btn btn-pen !px-3 whitespace-nowrap max-md:col-span-2" disabled={archived} onClick={() => nav(`/debt/new?customer=${id}`)}><NotebookPen size={20} aria-hidden />تسجيل دين</button>
            <button type="button" className="btn btn-plain !text-navy !px-3 whitespace-nowrap" disabled={archived || balance === 0} onClick={() => setDialog('pay')}><HandCoins size={20} aria-hidden />تسجيل دفعة</button>
            <button type="button" className="btn btn-plain !px-3 whitespace-nowrap" onClick={() => nav(`/reports?customer=${id}`)}><FileText size={20} aria-hidden />كشف حساب</button>
          </div>
        </div>

        <div className="mt-7 mb-3 flex min-h-11 items-center justify-between">
          <h2 className="text-xl font-semibold">سجل العمليات</h2>
          {deletedCount > 0 && <button type="button" className="btn btn-quiet !px-3" aria-pressed={showDeleted} onClick={() => setShowDeleted((v) => !v)}>{showDeleted ? 'إخفاء المحذوف' : `إظهار المحذوف (${deletedCount})`}</button>}
        </div>
        <div className="sheet overflow-hidden">
          {txs.length ? (
            <ul className="divide-y divide-ruled" aria-label="سجل العمليات">
              {txs.slice(0, limit).map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => setOpenTx(t.id)} className={cx('row-tap min-h-17 !gap-0 py-3', t.deletedAt !== null && 'opacity-55')}>
                    <span className="w-29 shrink-0 self-start ps-5 pe-1 text-[.95rem] leading-snug"><span className="block font-medium">{relativeDay(t.occurredAt)}</span><time dateTime={dayKey(t.occurredAt)} className="text-soft">{formatTime(t.occurredAt)}</time></span>
                    <span className="min-w-0 flex-1 px-4">
                      <span className="font-semibold">{typeName(t)}</span>
                      {t.deletedAt !== null && <span className="ms-2 text-soft">محذوف</span>}
                      {t.items.length > 0 && <span className="block text-[.975rem] break-words"><ItemList items={t.items} /></span>}
                      {t.notes && <span className="line-clamp-2 text-[.95rem] break-words text-soft">{t.notes}</span>}
                    </span>
                    <Money fils={t.amountFils} className={cx('shrink-0 self-start pe-6 text-[1.35rem] font-medium', t.type === 'debt' ? 'text-debt' : 'text-paid', t.deletedAt !== null && 'line-through')} />
                  </button>
                </li>
              ))}
            </ul>
          ) : <Empty title="لا توجد عمليات بعد">سجّل أول دين من الزر أعلاه.</Empty>}
          {txs.length > limit && <button type="button" className="btn btn-quiet w-full border-t border-ruled" onClick={() => setLimit((n) => n + PAGE)}>عرض عمليات أقدم ({txs.length - limit})</button>}
        </div>
      </div>
      {dialog === 'pay' && <PaymentModal customer={c} onClose={() => setDialog(null)} />}
      {dialog === 'edit' && <CustomerForm customer={c} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); toast('حُفظت بيانات العميل') }} />}
      {dialog === 'remove' && (
        <Confirm title={`حذف ${c.name}؟`} action={data.txs.length ? 'أرشفة العميل' : 'حذف العميل'} onClose={() => setDialog(null)}
          onConfirm={async () => { const r = await removeCustomer(id); toast(r === 'archived' ? 'نُقل العميل إلى الأرشيف' : 'حُذف العميل'); nav('/customers') }}>
          {data.txs.length ? <>
            <p>لهذا العميل سجلات مالية، لذلك يُنقل إلى الأرشيف بدل حذفه نهائيًا. يختفي من القائمة والبحث، وتبقى كل ديونه ودفعاته محفوظة، ويمكنك إعادته متى شئت.</p>
            {balance > 0 && <Notice tone="warn">ما زال عليه <Money fils={balance} className="font-bold" /> د.أ. يبقى هذا المبلغ ضمن إجمالي الذمم.</Notice>}
          </> : <p>لا توجد أي عمليات لهذا العميل. سيُحذف نهائيًا.</p>}
        </Confirm>
      )}
      {openTx && <TransactionModal txId={openTx} onClose={() => setOpenTx(null)} />}
    </div>
  )
}
