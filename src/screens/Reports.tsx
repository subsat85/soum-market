import { Download, ExternalLink, MessageCircle, Share2 } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import boldUrl from '../assets/fonts/IBMPlexSansArabic-SemiBold.ttf?url'
import regularUrl from '../assets/fonts/IBMPlexSansArabic-Regular.ttf?url'
import { db } from '../data/db'
import { dayKey, formatDay, formatDayNumeric, formatTime, isDayKey, monthEnd, monthStart } from '../domain/dates'
import { formatFils } from '../domain/money'
import { buildStatement } from '../domain/statement'
import { whatsappNumber } from '../domain/text'
import type { Customer } from '../domain/types'
import { CustomerPicker } from '../ui/customers'
import { canShareFile, downloadBlob, shareFile } from '../ui/files'
import { cx, Empty, Field, Modal, Money, Notice, Page } from '../ui/kit'
import { useApp } from '../ui/state'
import { ItemList, typeName } from '../ui/transactions'

type Preset = 'all' | 'month' | 'last' | 'quarter' | 'custom'
const PRESETS: [Preset, string][] = [['all', 'كل الفترة'], ['month', 'هذا الشهر'], ['last', 'الشهر الماضي'], ['quarter', 'آخر 3 أشهر'], ['custom', 'فترة محددة']]

export default function Reports() {
  const { customers } = useApp()
  const [params, setParams] = useSearchParams()
  const customer = customers?.find((c) => c.id === params.get('customer'))
  if (!customers) return null
  if (!customer) return (
    <Page title="كشف حساب عميل"><p className="-mt-3 mb-4 text-soft">اختر العميل لإعداد كشف حسابه.</p><div className="max-w-3xl"><CustomerPicker large onPick={(c) => setParams({ customer: c.id })} /></div></Page>
  )
  return <StatementView key={customer.id} customer={customer} onChange={() => setParams({})} />
}

function StatementView({ customer, onChange }: { customer: Customer; onChange: () => void }) {
  const { settings } = useApp()
  const today = dayKey(Date.now())
  const [preset, setPreset] = useState<Preset>('all')
  const [from, setFrom] = useState(monthStart(today))
  const [to, setTo] = useState(today)
  const [manual, setManual] = useState(false)
  const [shareNote, setShareNote] = useState<string | null>(null)
  const txs = useLiveQuery(() => db.transactions.where('customerId').equals(customer.id).toArray(), [customer.id])

  const [start, end]: [string | null, string] = preset === 'all' ? [null, today] : preset === 'month' ? [monthStart(today), today]
    : preset === 'last' ? [monthStart(today, -1), monthEnd(today, -1)] : preset === 'quarter' ? [monthStart(today, -2), today] : [from, to]
  const valid = preset !== 'custom' || (isDayKey(from) && isDayKey(to) && from <= to)
  const st = useMemo(() => (txs && valid ? buildStatement(txs, start, end) : null), [txs, start, end, valid])
  const firstDay = useMemo(() => { const live = txs?.filter((t) => t.deletedAt === null); return live?.length ? dayKey(Math.min(...live.map((t) => t.occurredAt))) : null }, [txs])

  // The PDF is prepared in advance: Safari only opens the share sheet straight from a tap.
  const [pdf, setPdf] = useState<{ file: File; url: string } | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setPdf(null); setFailed(false); setShareNote(null)
    if (!st) return
    let live = true
    let url = ''
    const t = setTimeout(async () => {
      try {
        const [{ buildStatementPdf }, regular, bold] = await Promise.all([import('../pdf/statementPdf'), ...[regularUrl, boldUrl].map((u) => fetch(u).then((r) => { if (!r.ok) throw new Error('font'); return r.arrayBuffer() }))])
        const bytes = await buildStatementPdf({ storeName: settings.storeName, customer, statement: st, firstDay, generatedAt: Date.now(), fonts: { regular, bold } })
        if (!live) return
        const name = `كشف حساب ${customer.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim()} ${end}.pdf`
        const file = new File([bytes as BlobPart], name, { type: 'application/pdf' })
        url = URL.createObjectURL(file)
        setPdf({ file, url })
      } catch (e) { console.error(e); if (live) setFailed(true) }
    }, 250)
    return () => { live = false; clearTimeout(t); if (url) setTimeout(() => URL.revokeObjectURL(url), 60_000) }
  }, [st, customer.name, customer.phone, settings.storeName, firstDay, end])

  const share = async () => {
    if (!pdf) return
    if (!canShareFile(pdf.file)) { setManual(true); return }
    const r = await shareFile(pdf.file, `كشف حساب ${customer.name}`)
    if (r === 'failed') setManual(true)
    else if (r === 'done') setShareNote('أُغلقت نافذة المشاركة. تأكد داخل WhatsApp أن الملف أُرسل.')
  }
  const wa = whatsappNumber(customer.phone)
  const message = st ? `مرحبًا ${customer.name}،\nكشف حسابك${settings.storeName ? ` لدى ${settings.storeName}` : ''} حتى ${formatDay(end)}:\nالرصيد المستحق ${formatFils(st.closingFils)} دينار.` : ''

  return (
    <Page wide title="كشف حساب عميل" actions={<button type="button" className="btn btn-plain" onClick={onChange}>تغيير العميل</button>}>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[20rem_minmax(0,1fr)] lg:gap-6">
        <div className="space-y-4 lg:sticky lg:top-0">
          <div className="sheet p-5">
            <h2 className="text-xl font-bold">{customer.name}</h2>
            <p className="text-soft">{customer.phone ? <bdi dir="ltr">{customer.phone}</bdi> : 'بدون رقم هاتف'}</p>
            <h3 className="mt-4 mb-2 font-medium">الفترة</h3>
            <div className="grid grid-cols-2 gap-2">{PRESETS.map(([v, l]) => <button key={v} type="button" aria-pressed={preset === v} onClick={() => setPreset(v)} className={cx('min-h-12 rounded-xl border px-2 font-medium', v === 'all' && 'col-span-2', preset === v ? 'border-pen bg-pen text-white' : 'border-ruled')}>{l}</button>)}</div>
            {preset === 'custom' && (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Field label="من">{(f) => <input id={f} type="date" className="input !px-3" value={from} max={to || today} onChange={(e) => setFrom(e.target.value)} />}</Field>
                <Field label="إلى">{(f) => <input id={f} type="date" className="input !px-3" value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)} />}</Field>
              </div>
            )}
          </div>
          {!valid && <Notice tone="error">تاريخ البداية يجب أن يكون قبل تاريخ النهاية.</Notice>}
          {failed && <Notice tone="error">تعذّر إنشاء ملف PDF. افتح التطبيق مرة واحدة مع إنترنت ثم أعد المحاولة.</Notice>}
          <div className="space-y-2.5">
            <button type="button" className="btn btn-paid min-h-14 w-full text-lg" disabled={!pdf} onClick={share}><Share2 size={22} aria-hidden />{pdf || failed || !valid ? 'مشاركة عبر WhatsApp' : 'يجري تجهيز الملف'}</button>
            <div className="grid grid-cols-2 gap-2.5">
              <button type="button" className="btn btn-plain !px-3" disabled={!pdf} onClick={() => pdf && downloadBlob(pdf.file, pdf.file.name)}><Download size={20} aria-hidden />تنزيل PDF</button>
              {pdf ? <a className="btn btn-plain !px-3" href={pdf.url} target="_blank" rel="noreferrer"><ExternalLink size={20} aria-hidden />فتح للطباعة</a> : <button type="button" className="btn btn-plain !px-3" disabled>فتح للطباعة</button>}
            </div>
            <p className="px-1 text-[.95rem] text-soft">تفتح قائمة المشاركة، فاختر WhatsApp ثم العميل واضغط إرسال. <button type="button" className="min-h-11 font-medium text-pen underline underline-offset-4" onClick={() => setManual(true)}>WhatsApp غير ظاهر؟</button></p>
            {shareNote && <Notice>{shareNote}</Notice>}
          </div>
        </div>

        {st && (
          <article className="sheet overflow-hidden" aria-label="معاينة الكشف">
            <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-ruled px-5 py-4"><h2 className="text-lg font-bold">معاينة</h2><p className="text-soft">{start || firstDay ? `من ${formatDay(start ?? firstDay!)} إلى ${formatDay(end)}` : `حتى ${formatDay(end)}`}</p></header>
            <dl className="grid grid-cols-2 gap-y-4 bg-desk/60 px-5 py-4 md:grid-cols-4">
              {([['الرصيد الافتتاحي', st.openingFils, ''], ['مجموع الديون', st.debtFils, 'text-debt'], ['مجموع الدفعات', st.paidFils, 'text-paid'], ['الرصيد الختامي', st.closingFils, '']] as const).map(([l, v, c]) => <div key={l}><dt className="text-[.95rem] text-soft">{l}</dt><dd><Money fils={v} className={cx('text-xl font-bold', c)} /></dd></div>)}
            </dl>
            {st.rows.length ? (
              <table className="w-full border-t border-ruled">
                <thead><tr className="text-[.95rem] text-soft"><th className="py-2 ps-5 text-right font-medium">التاريخ</th><th className="px-2 text-right font-medium">البيان</th><th className="px-4 text-left font-medium">المبلغ</th><th className="pe-5 text-left font-medium max-md:hidden">الرصيد</th></tr></thead>
                <tbody className="divide-y divide-ruled border-t border-ruled">
                  {st.rows.map(({ tx, balanceAfter }) => (
                    <tr key={tx.id} className="align-top">
                      <td className="py-2.5 ps-5 text-[.95rem] whitespace-nowrap">{formatDayNumeric(dayKey(tx.occurredAt))}<span className="block text-soft">{formatTime(tx.occurredAt)}</span></td>
                      <td className="px-2 py-2.5"><span className="font-semibold">{typeName(tx)}</span>{tx.items.length > 0 && <span className="block text-[.95rem]"><ItemList items={tx.items} /></span>}{tx.notes && <span className="block text-[.95rem] text-soft">{tx.notes}</span>}</td>
                      <td className={cx('px-4 py-2.5 text-left font-bold max-md:pe-5', tx.type === 'debt' ? 'text-debt' : 'text-paid')}><Money fils={tx.amountFils} /></td>
                      <td className="py-2.5 pe-5 text-left font-semibold max-md:hidden"><Money fils={balanceAfter} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <Empty title="لا توجد عمليات خلال هذه الفترة" />}
          </article>
        )}
      </div>
      {manual && pdf && (
        <Modal title="الإرسال عبر WhatsApp يدويًا" onClose={() => setManual(false)} width="32rem">
          <p className="mb-4">المتصفح لا يستطيع إرفاق الملف بنفسه، لذلك تُرفقه أنت داخل المحادثة.</p>
          <ol className="space-y-3">
            <li className="flex items-center justify-between gap-3 rounded-xl border border-ruled p-3"><span><b>1.</b> نزّل ملف PDF</span><button type="button" className="btn btn-plain" onClick={() => downloadBlob(pdf.file, pdf.file.name)}><Download size={20} aria-hidden />تنزيل</button></li>
            <li className="flex items-center justify-between gap-3 rounded-xl border border-ruled p-3"><span><b>2.</b> {wa ? 'افتح محادثة العميل' : 'افتح WhatsApp واختر العميل'}</span><a className="btn btn-paid" target="_blank" rel="noreferrer" href={`https://wa.me/${wa ?? ''}?text=${encodeURIComponent(message)}`}><MessageCircle size={20} aria-hidden />فتح</a></li>
            <li className="rounded-xl border border-ruled p-3"><b>3.</b> أرفق الملف من «التنزيلات» ثم اضغط إرسال</li>
          </ol>
        </Modal>
      )}
    </Page>
  )
}
