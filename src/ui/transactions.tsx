import { Pencil, RotateCcw, StickyNote, Trash2 } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { db, newId } from '../data/db'
import { createTransaction, deleteTransaction, restoreTransaction, updateTransaction } from '../data/transactions'
import { formatDateTime } from '../domain/dates'
import { AppError } from '../domain/errors'
import { filsToInput, formatFils, parseFils } from '../domain/money'
import { balanceOf, type AuditEntry, type Customer, type Transaction, type TxItem } from '../domain/types'
import { AmountInput, Confirm, cx, Keypad, Modal, Money, Notice, useSubmit, useToast } from './kit'

export const typeName = (t: { type: string }) => (t.type === 'debt' ? 'دين' : 'دفعة')

export function PaymentModal({ customer, tx, onClose, onDone }: { customer: Customer; tx?: Transaction; onClose: () => void; onDone?: () => void }) {
  const [id] = useState(newId)
  const [amount, setAmount] = useState(tx ? filsToInput(tx.amountFils) : '')
  const [notes, setNotes] = useState(tx?.notes ?? '')
  const [showNotes, setShowNotes] = useState(!!tx?.notes)
  const { busy, error, setError, run } = useSubmit()
  const toast = useToast()
  // When editing, the old payment is given back before the new one is compared.
  const due = balanceOf(customer) + (tx?.amountFils ?? 0)
  const fils = parseFils(amount)
  const over = fils !== null && fils > due
  const change = (v: string) => { setAmount(v); setError(null) }

  const save = () => run(async () => {
    if (!fils) throw new AppError('أدخل مبلغ الدفعة.')
    const input = { type: 'payment' as const, entryMode: 'manual' as const, amountFils: fils, items: [], notes }
    if (tx) await updateTransaction(tx.id, input)
    else await createTransaction(id, customer.id, input)
    toast(tx ? 'حُفظ التعديل' : `سُجّلت دفعة ${formatFils(fils)} د.أ`)
    onDone?.()
    onClose()
  })

  return (
    <Modal title={tx ? 'تعديل الدفعة' : `دفعة من ${customer.name}`} onClose={onClose} busy={busy} width="46rem"
      footer={<><button type="submit" form="payment-form" className="btn btn-pen flex-1" disabled={busy || !fils || over}>{tx ? 'حفظ التعديل' : 'تسجيل الدفعة'}</button><button type="button" className="btn btn-plain" disabled={busy} onClick={onClose}>إلغاء</button></>}>
      {/* Amount, totals and the whole keypad come first, so the optional note can never push a key out of view */}
      <form id="payment-form" className="pay-keys grid gap-3 md:grid-cols-2 md:grid-rows-[auto_1fr] md:gap-x-6 md:gap-y-4" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <div className="grid grid-cols-2 gap-3 md:col-start-1 md:grid-cols-1 md:gap-4">
          <div className="max-md:col-span-2">
            <p className="mb-1.5 font-medium max-md:sr-only">مبلغ الدفعة <span className="font-normal text-soft">بالدينار</span></p>
            <AmountInput label="مبلغ الدفعة" autoFocus value={amount} onChange={change} className="input !min-h-14 !py-1 text-center !text-4xl font-light text-paid md:!min-h-17" />
          </div>
          <button type="button" className="btn btn-plain w-full !px-2 max-md:flex-col max-md:!gap-0 max-md:text-[.95rem] max-md:leading-tight" onClick={() => change(filsToInput(due))}>كامل المستحق <Money fils={due} /></button>
          <div aria-live="polite" className={cx('well flex min-h-13 flex-wrap items-center justify-between gap-x-2 px-4 leading-tight max-md:flex-col max-md:flex-nowrap max-md:justify-center max-md:text-[.95rem] md:px-5', over && 'text-danger')}>
            {over ? <span className="font-medium">الدفعة أكبر من المستحق</span> : <><span>المتبقي<span className="max-md:hidden"> بعد الدفعة</span></span><Money fils={due - (fils ?? 0)} className="font-bold md:text-xl" /></>}
          </div>
        </div>
        <div className="md:col-start-2 md:row-span-2 md:row-start-1 md:self-center"><Keypad value={amount} onChange={change} keyClass="h-[var(--key)]" /></div>
        <div className="space-y-3 md:col-start-1">
          {error && <Notice tone="error">{error}</Notice>}
          {showNotes
            ? <input className="input" aria-label="ملاحظة" placeholder="ملاحظة" autoFocus={!tx} value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} />
            : <button type="button" className="btn btn-quiet !min-h-11 !px-2" onClick={() => setShowNotes(true)}><StickyNote size={19} aria-hidden />إضافة ملاحظة</button>}
        </div>
      </form>
    </Modal>
  )
}

export function ItemList({ items }: { items: TxItem[] }) {
  return <>{items.map((i) => (i.priceFils === null ? i.name : `${i.name} (\u2066${formatFils(i.priceFils)}\u2069)`)).join('، ')}</>
}

const FIELD: Record<string, string> = {
  name: 'الاسم', category: 'القسم', active: 'الظهور', phone: 'رقم الهاتف', amountFils: 'المبلغ', entryMode: 'طريقة الإدخال', items: 'المنتجات', notes: 'الملاحظة', type: 'النوع', balanceFils: 'الرصيد',
  storeName: 'اسم المحل', alertEnabled: 'تنبيه الحد', alertThresholdFils: 'حد التنبيه', autoLockMinutes: 'القفل التلقائي (دقائق)',
  customers: 'العملاء', products: 'المنتجات', debts: 'الديون', payments: 'الدفعات',
}
function show(key: string, v: unknown): string {
  if (v === null || v === undefined || v === '') return 'فارغ'
  if (key.endsWith('Fils')) return `${formatFils(v as number)} د.أ`
  if (key === 'entryMode') return v === 'products' ? 'من المنتجات' : 'مبلغ مباشر'
  if (key === 'type') return typeName({ type: String(v) })
  if (key === 'active') return v ? 'ظاهر' : 'مخفي'
  if (typeof v === 'boolean') return v ? 'مفعّل' : 'متوقف'
  if (Array.isArray(v)) return v.length ? (v as TxItem[]).map((i) => (i.priceFils === null ? i.name : `${i.name} (${formatFils(i.priceFils)})`)).join('، ') : 'فارغ'
  return String(v)
}
const ACTION: Record<string, string> = { update: 'تعديل', delete: 'حذف', restore: 'استرجاع', archive: 'أرشفة', import: 'استعادة نسخة' }
const ENTITY: Record<string, string> = { customer: 'عميل', transaction: 'عملية', product: 'منتج', category: 'قسم', settings: 'الإعدادات', backup: 'البيانات' }

export function AuditRow({ a, withLabel }: { a: AuditEntry; withLabel?: boolean }) {
  const keys = Object.keys(FIELD).filter((k) => JSON.stringify(a.before?.[k]) !== JSON.stringify(a.after?.[k]) && (k in (a.before ?? {}) || k in (a.after ?? {})))
  const kind = a.entity === 'transaction' ? typeName({ type: String(a.before?.type ?? a.after?.type) }) : ENTITY[a.entity]
  return (
    <div className="px-5 py-3.5">
      <p className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span className="font-semibold">{ACTION[a.action]} {a.entity === 'settings' || a.entity === 'backup' ? '' : kind}{withLabel && <span className="font-normal"> {a.label}</span>}</span>
        <span className="text-[.95rem] text-soft">{formatDateTime(a.at)}</span>
      </p>
      <dl className="mt-1 space-y-0.5 text-[.975rem]">
        {keys.map((k) => (
          <div key={k} className="flex flex-wrap gap-x-2">
            <dt className="text-soft">{FIELD[k]}:</dt>
            <dd>
              {a.before && <span className={cx(a.after && 'text-soft line-through')}><bdi>{show(k, a.before[k])}</bdi></span>}
              {a.before && a.after && <span className="px-1.5 text-soft">صار</span>}
              {a.after && <bdi className="font-medium">{show(k, a.after[k])}</bdi>}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

export function TransactionModal({ txId, onClose }: { txId: string; onClose: () => void }) {
  const nav = useNavigate()
  const toast = useToast()
  const [mode, setMode] = useState<'view' | 'delete' | 'edit'>('view')
  const { busy, error, run } = useSubmit()
  const data = useLiveQuery(async () => {
    const tx = await db.transactions.get(txId)
    if (!tx) return null
    const customer = await db.customers.get(tx.customerId)
    const audit = await db.audit.where('entityId').equals(txId).toArray()
    return customer ? { tx, customer, audit: audit.sort((a, b) => b.at - a.at) } : null
  }, [txId])
  if (!data) return null
  const { tx, customer, audit } = data

  if (mode === 'edit') return <PaymentModal customer={customer} tx={tx} onClose={() => setMode('view')} />
  if (mode === 'delete') return (
    <Confirm title={`حذف ${typeName(tx)}؟`} action={`حذف ${tx.type === 'debt' ? 'الدين' : 'الدفعة'}`} onClose={() => setMode('view')} onConfirm={async () => { await deleteTransaction(tx.id); toast(tx.type === 'debt' ? 'حُذف الدين' : 'حُذفت الدفعة'); onClose() }}>
      <p>سيُحذف {typeName(tx)} بمبلغ <Money fils={tx.amountFils} className="font-bold" /> د.أ من حساب {customer.name}، ويُعاد حساب الرصيد. يبقى السجل في «سجل التعديلات» ويمكنك استرجاعه.</p>
    </Confirm>
  )
  return (
    <Modal title={`${typeName(tx)}، ${customer.name}`} onClose={onClose} busy={busy} width="36rem" footer={tx.deletedAt === null ? <>
      <button type="button" className="btn btn-pen flex-1" onClick={() => (tx.type === 'debt' ? nav(`/debt/${tx.id}/edit`) : setMode('edit'))}><Pencil size={20} aria-hidden />تعديل</button>
      <button type="button" className="btn btn-plain flex-1 !text-danger" onClick={() => setMode('delete')}><Trash2 size={20} aria-hidden />حذف</button>
    </> : <button type="button" disabled={busy} className="btn btn-pen flex-1" onClick={() => run(async () => { await restoreTransaction(tx.id); toast('استُرجعت العملية') })}><RotateCcw size={20} aria-hidden />استرجاع العملية</button>}>
      <div className="space-y-5">
        {tx.deletedAt !== null && <Notice tone="warn">هذه العملية محذوفة ولا تدخل في الرصيد.</Notice>}
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <Money fils={tx.amountFils} unit className={cx('text-5xl font-light', tx.type === 'debt' ? 'text-debt' : 'text-paid')} />
          <span className="text-soft">{formatDateTime(tx.occurredAt)}</span>
        </div>
        {tx.items.length > 0 && (
          <div>
            <h3 className="mb-1 font-semibold">المنتجات</h3>
            <ul className="divide-y divide-ruled border-y border-ruled">
              {tx.items.map((i, n) => <li key={n} className="flex justify-between gap-4 py-2"><span>{i.name}</span>{i.priceFils !== null ? <Money fils={i.priceFils} className="font-medium" /> : tx.entryMode === 'products' && <span className="text-soft">بدون سعر</span>}</li>)}
            </ul>
          </div>
        )}
        {tx.notes && <div><h3 className="font-semibold">ملاحظة</h3><p className="break-words whitespace-pre-wrap">{tx.notes}</p></div>}
        {error && <Notice tone="error">{error}</Notice>}
        {audit.length > 0 && <div><h3 className="font-semibold">التعديلات السابقة</h3><div className="-mx-5 divide-y divide-ruled">{audit.map((a) => <AuditRow key={a.id} a={a} />)}</div></div>}
      </div>
    </Modal>
  )
}
