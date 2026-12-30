import { Archive, Phone, Search, TriangleAlert, UserPlus, X } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { createCustomer, updateCustomer } from '../data/customers'
import { db, newId } from '../data/db'
import { balanceOf, isOverLimit, type Customer } from '../domain/types'
import { cx, Empty, Field, Modal, Money, Notice, useSubmit } from './kit'
import { byRecent, searchCustomers, useApp } from './state'

export function SearchField({ value, onChange, placeholder = 'ابحث بالاسم أو رقم الهاتف', large }: { value: string; onChange: (v: string) => void; placeholder?: string; large?: boolean }) {
  return (
    <div className="relative">
      <Search size={large ? 26 : 22} aria-hidden className="pointer-events-none absolute inset-y-0 start-5 my-auto text-soft" />
      <input type="search" data-search enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} aria-label={placeholder} placeholder={placeholder}
        value={value} onChange={(e) => onChange(e.target.value)} className={cx('input !ps-14 !pe-14', large && '!min-h-18 !rounded-[1.6rem] !text-xl')} />
      {value && <button type="button" aria-label="مسح البحث" onClick={() => onChange('')} className="absolute inset-y-0 end-1 grid w-12 place-items-center text-soft"><X size={22} /></button>}
    </div>
  )
}

export function OverLimitTag() {
  return <span className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 shadow-pressed text-[.875rem] font-medium text-warn"><TriangleAlert size={15} aria-hidden />تجاوز الحد</span>
}

export function CustomerRow({ c, onSelect, selected, trailing }: { c: Customer; onSelect: () => void; selected?: boolean; trailing?: ReactNode }) {
  const { settings } = useApp()
  const b = balanceOf(c)
  return (
    <div className={cx('flex items-center', selected && 'shadow-pressed')}>
      <button type="button" onClick={onSelect} aria-current={selected || undefined} className="row-tap min-h-18 min-w-0 flex-1 px-5 py-2.5">
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2"><span className="truncate text-lg font-semibold">{c.name}</span>{isOverLimit(c, settings) && <OverLimitTag />}</span>
          <span className="flex items-center gap-1.5 text-[.95rem] text-soft">
            {c.phone ? <><Phone size={15} aria-hidden /><span dir="ltr">{c.phone}</span></> : 'بدون رقم هاتف'}
            {c.archivedAt !== null && <span className="ms-2 inline-flex items-center gap-1"><Archive size={15} aria-hidden />مؤرشف</span>}
          </span>
        </span>
        {b === 0 ? <span className="shrink-0 font-medium text-paid">لا ذمم</span> : <Money fils={b} className="shrink-0 text-[1.35rem] font-medium" />}
      </button>
      {trailing}
    </div>
  )
}

/** Search plus recent customers. Used wherever a customer has to be chosen. */
export function CustomerPicker({ onPick, large, limit = 8, renderTrailing, emptyList }: { onPick: (c: Customer) => void; large?: boolean; limit?: number; renderTrailing?: (c: Customer) => ReactNode; emptyList?: ReactNode }) {
  const { customers } = useApp()
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState(false)
  const active = useMemo(() => (customers ?? []).filter((c) => c.archivedAt === null), [customers])
  const searching = q.trim() !== ''
  const list = useMemo(() => (searching ? searchCustomers(active, q).slice(0, 30) : [...active].sort(byRecent).slice(0, limit)), [active, q, searching, limit])
  return (
    <div>
      <SearchField value={q} onChange={setQ} large={large} />
      {searching || !emptyList ? (
        <div className="sheet mt-5 overflow-hidden">
          {!searching && active.length > 0 && <p className="px-5 pt-4 pb-1 font-medium text-soft">آخر العملاء</p>}
          <ul className="divide-y divide-ruled" aria-label={searching ? 'نتائج البحث' : 'آخر العملاء'}>
            {list.map((c) => <li key={c.id}><CustomerRow c={c} onSelect={() => { setQ(''); onPick(c) }} trailing={renderTrailing?.(c)} /></li>)}
          </ul>
          {customers && !list.length && <Empty title={searching ? `لا يوجد عميل باسم «${q.trim()}»` : 'لا يوجد عملاء بعد'} />}
          <button type="button" onClick={() => setAdding(true)} className="row-tap min-h-15 border-t border-ruled px-5 font-semibold text-pen"><UserPlus size={22} aria-hidden />{searching && !list.length ? `إضافة «${q.trim()}» كعميل جديد` : 'إضافة عميل جديد'}</button>
        </div>
      ) : emptyList}
      {adding && <CustomerForm initialText={list.length ? '' : q} onClose={() => setAdding(false)} onSaved={(c) => { setAdding(false); setQ(''); onPick(c) }} />}
    </div>
  )
}

export function CustomerForm({ customer, initialText = '', onClose, onSaved }: { customer?: Customer; initialText?: string; onClose: () => void; onSaved: (c: Customer) => void }) {
  const isPhone = /^[\d\s+٠-٩()-]{4,}$/.test(initialText.trim())
  const [id] = useState(() => customer?.id ?? newId())
  const [name, setName] = useState(customer?.name ?? (isPhone ? '' : initialText.trim()))
  const [phone, setPhone] = useState(customer?.phone ?? (isPhone ? initialText.trim() : ''))
  const [conflict, setConflict] = useState<{ reason: 'exact' | 'similar'; matches: Customer[] } | null>(null)
  const { busy, error, run } = useSubmit()

  const save = (allowSimilar: boolean) => run(async () => {
    const r = customer ? await updateCustomer(id, { name, phone }, allowSimilar) : await createCustomer(id, { name, phone }, allowSimilar)
    if (!r.ok) { setConflict(r); return }
    onSaved((await db.customers.get(id))!)
  })

  return (
    <Modal title={customer ? 'تعديل بيانات العميل' : 'عميل جديد'} onClose={onClose} busy={busy} width="30rem"
      footer={<><button type="submit" form="customer-form" disabled={busy} className="btn btn-pen flex-1">{customer ? 'حفظ التعديل' : 'إضافة العميل'}</button><button type="button" className="btn btn-plain" onClick={onClose} disabled={busy}>إلغاء</button></>}>
      <form id="customer-form" className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(false) }}>
        <Field label="اسم العميل">{(f) => <input id={f} className="input" value={name} maxLength={80} autoComplete="off" data-autofocus onChange={(e) => { setName(e.target.value); setConflict(null) }} />}</Field>
        <Field label="رقم الهاتف" hint="اختياري">{(f) => <input id={f} className="input text-right" dir="ltr" type="tel" inputMode="tel" autoComplete="off" value={phone} onChange={(e) => { setPhone(e.target.value); setConflict(null) }} />}</Field>
        {error && <Notice tone="error">{error}</Notice>}
        {conflict && (
          <Notice tone="warn">
            <p className="font-semibold">{conflict.reason === 'exact' ? 'هذا العميل مسجّل من قبل بنفس الاسم والرقم.' : 'يوجد عميل بنفس الاسم أو الرقم. تأكد أنه ليس الشخص نفسه.'}</p>
            <ul className="mt-2 space-y-2">
              {conflict.matches.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 text-ink">
                  <span><b>{m.name}</b>{m.phone && <span dir="ltr" className="ms-2">{m.phone}</span>}{m.archivedAt !== null && ' (مؤرشف)'}</span>
                  {!customer && <button type="button" className="btn btn-plain" onClick={() => onSaved(m)}>استخدام هذا العميل</button>}
                </li>
              ))}
            </ul>
            {conflict.reason === 'similar' && <button type="button" className="btn btn-plain mt-3" disabled={busy} onClick={() => save(true)}>شخص مختلف، احفظه</button>}
          </Notice>
        )}
      </form>
    </Modal>
  )
}
