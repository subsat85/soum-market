import { Check, Plus, StickyNote, X } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { db, newId } from '../data/db'
import { addProduct } from '../data/products'
import { createTransaction, updateTransaction } from '../data/transactions'
import { formatDateTime } from '../domain/dates'
import { byOrder } from '../domain/catalog'
import { AppError } from '../domain/errors'
import { filsToInput, formatFils, parseFils, sumFils } from '../domain/money'
import { searchKey } from '../domain/text'
import { balanceOf, type Customer, type EntryMode, type Transaction } from '../domain/types'
import { CustomerPicker, OverLimitTag, SearchField } from '../ui/customers'
import { AmountInput, Chips, CountPill, cx, Empty, Keypad, Money, Notice, Segmented, useSubmit, useToast } from '../ui/kit'
import { useApp } from '../ui/state'

/** One selected item. The same product appears twice only when the user asks for it. */
interface Line { key: string; productId: string | null; name: string; price: string }

/** Phones use their own compact number pad; the on-screen keypad would push the products out of view. */
const isPhone = () => window.matchMedia('(max-width: 739px)').matches

export function EditDebt() {
  const { txId } = useParams()
  const tx = useLiveQuery(async () => (await db.transactions.get(txId!)) ?? null, [txId])
  if (tx === undefined) return null
  if (!tx || tx.type !== 'debt' || tx.deletedAt !== null) return <div className="grid h-full place-items-center"><Empty title="لا يمكن تعديل هذه العملية"><Link className="btn btn-pen mt-3" to="/customers">العودة إلى العملاء</Link></Empty></div>
  return <DebtForm key={tx.id} tx={tx} />
}

export function NewDebt() {
  const [params] = useSearchParams()
  // A new form (and a new record id) for every visit and every preselected customer.
  return <DebtForm key={params.get('customer') ?? 'new'} />
}

function DebtForm({ tx }: { tx?: Transaction }) {
  const { customers, settings } = useApp()
  const [params] = useSearchParams()
  const nav = useNavigate()
  const toast = useToast()
  const [id] = useState(newId)
  const [phone] = useState(isPhone)
  const [customerId, setCustomerId] = useState<string | null>(tx?.customerId ?? params.get('customer'))
  const [mode, setMode] = useState<EntryMode>(tx?.entryMode ?? 'manual')
  const [amount, setAmount] = useState(tx?.entryMode === 'manual' ? filsToInput(tx.amountFils) : '')
  const [lines, setLines] = useState<Line[]>(() => tx?.items.map((i) => ({ key: newId(), productId: i.productId, name: i.name, price: i.priceFils === null ? '' : filsToInput(i.priceFils) })) ?? [])
  const [activeKey, setActiveKey] = useState<string | null>(null)
  const [notes, setNotes] = useState(tx?.notes ?? '')
  const [showNotes, setShowNotes] = useState(!!tx?.notes)
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('all')
  const { busy, error, setError, run } = useSubmit()

  const catalog = useLiveQuery(async () => ({ products: (await db.products.toArray()).sort(byOrder), categories: (await db.categories.toArray()).sort(byOrder) }))
  const customer = customers?.find((c) => c.id === customerId && c.archivedAt === null) ?? (tx ? customers?.find((c) => c.id === customerId) : undefined)

  const groups = useMemo(() => {
    const k = searchKey(q)
    return (catalog?.categories ?? []).filter((c) => k || cat === 'all' || c.id === cat)
      .map((c) => ({ c, items: catalog!.products.filter((p) => p.active && p.categoryId === c.id && (!k || p.nameKey.includes(k))) }))
      .filter((g) => g.items.length)
  }, [catalog, q, cat])
  const matches = groups.flatMap((g) => g.items)
  const canAdd = q.trim() !== '' && !matches.some((p) => p.nameKey === searchKey(q))

  const byPrice = mode === 'products'
  const prices = lines.map((l) => (l.price ? parseFils(l.price) : null))
  const total = byPrice ? sumFils(prices.map((p) => p ?? 0)) : (parseFils(amount) ?? 0)
  const unpriced = byPrice ? prices.filter((p) => !p).length : 0
  const active = lines.find((l) => l.key === activeKey)

  const setPrice = (key: string, price: string) => { setError(null); setLines((ls) => ls.map((l) => (l.key === key ? { ...l, price } : l))) }
  const append = (p: { productId: string | null; name: string }) => { const key = newId(); setLines((ls) => [...ls, { key, productId: p.productId, name: p.name, price: '' }]); setActiveKey(key) }
  const remove = (key: string) => { setLines((ls) => ls.filter((l) => l.key !== key)); if (activeKey === key) setActiveKey(null) }
  const tap = (p: { id: string; name: string }) => {
    const first = lines.find((l) => l.productId === p.id)
    if (!first) append({ productId: p.id, name: p.name })
    else if (byPrice) setActiveKey(first.key)
    else setLines((ls) => ls.filter((l) => l.productId !== p.id))
  }
  const addNew = () => run(async () => {
    const { product } = await addProduct(q, cat === 'all' ? undefined : cat)
    setQ('')
    if (!lines.some((l) => l.productId === product.id)) append({ productId: product.id, name: product.name })
  })
  const switchMode = (m: EntryMode) => {
    setError(null)
    if (m === 'manual' && total > 0) setAmount(filsToInput(total))
    setMode(m)
  }

  const save = () => run(async () => {
    if (!customer) throw new AppError('اختر العميل أولًا.')
    if (!byPrice && !total) throw new AppError('أدخل مبلغ الدين.')
    const input = { type: 'debt' as const, entryMode: mode, amountFils: total, notes, items: lines.map((l, i) => ({ productId: l.productId, name: l.name, priceFils: prices[i] || null })) }
    if (tx) {
      const { changed } = await updateTransaction(tx.id, input)
      toast(changed ? 'حُفظ التعديل' : 'لم يتغيّر شيء')
    } else {
      await createTransaction(id, customer.id, input)
      toast(`سُجّل دين ${formatFils(total)} د.أ على ${customer.name}`)
    }
    nav(`/customers/${customer.id}`, { replace: true })
  })

  if (!customers) return null
  if (!customer) return (
    <div className="scroll h-full"><div className="mx-auto max-w-3xl px-5 py-6 md:px-8 md:py-7">
      <h1 className="text-[1.75rem] font-semibold md:text-[2rem]">تسجيل دين</h1>
      <p className="mt-1 mb-5 text-soft">على مَن تريد تسجيل الدين؟</p>
      <CustomerPicker large limit={8} onPick={(c: Customer) => setCustomerId(c.id)} />
    </div></div>
  )

  const after = balanceOf(customer) - (tx?.amountFils ?? 0) + total
  const willExceed = settings.alertEnabled && after > settings.alertThresholdFils
  const saveLabel = tx ? 'حفظ التعديل' : 'تسجيل الدين'

  return (
    <form className="scroll h-full md:overflow-hidden" onSubmit={(e) => { e.preventDefault(); void save() }}>
      <div className="flex min-h-full flex-col gap-5 p-4 md:grid md:h-full md:grid-cols-[minmax(0,1fr)_17.5rem] md:grid-rows-[auto_minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_21rem] lg:px-6">

        {/* Who and how much */}
        <header className="sheet order-1 grid gap-x-6 gap-y-3 p-5 md:col-start-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:items-center">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-2xl font-semibold"><span className="sr-only">{tx ? 'تعديل دين على' : 'دين على'} </span>{customer.name}</h1>
              <p className="text-soft">{tx ? <>تعديل دين {formatDateTime(tx.occurredAt)}</> : <>رصيده الحالي <Money fils={balanceOf(customer)} className="font-semibold text-ink" /> د.أ</>}</p>
            </div>
            {!tx && <button type="button" className="btn btn-plain !min-h-11 !px-4" onClick={() => setCustomerId(null)}>تغيير</button>}
          </div>
          <div className="space-y-3">
            {byPrice
              ? <div className="well grid min-h-18 place-items-center" aria-live="polite"><Money fils={total} unit className="text-[2.6rem] leading-none font-light text-debt" /></div>
              : <AmountInput system={phone} label="مبلغ الدين بالدينار" autoFocus value={amount} onChange={(v) => { setError(null); setAmount(v) }} className="well block min-h-18 w-full bg-desk text-center text-[2.6rem] leading-none font-light text-debt placeholder:text-soft/60 focus:outline-[2.5px] focus:outline-pen/55" />}
            <Segmented label="طريقة الإدخال" value={mode} onChange={switchMode} options={[{ value: 'manual', label: 'مبلغ مباشر' }, { value: 'products', label: 'حسب الأسعار' }]} />
          </div>
        </header>

        {/* Catalogue, directly under the amount */}
        <section aria-label="المنتجات" className={cx('sheet flex min-h-0 flex-col overflow-hidden md:order-2 md:col-start-1 md:row-start-2', byPrice ? 'order-3' : 'order-2')}>
          <div className="flex gap-3 px-5 pt-5">
            <div className="flex-1" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (canAdd) void addNew(); else if (q && matches.length === 1) { tap(matches[0]); setQ('') } } }}>
              <SearchField value={q} onChange={setQ} placeholder="ابحث عن منتج أو أضف جديدًا" />
            </div>
            {canAdd && <button type="button" className="btn btn-pen !px-4" disabled={busy} onClick={addNew}><Plus size={20} aria-hidden />إضافة</button>}
          </div>
          {!q && catalog && <div className="mt-2.5 px-3.5"><Chips label="الأقسام" value={cat} onChange={setCat} options={[{ value: 'all', label: 'الكل' }, ...catalog.categories.map((c) => ({ value: c.id, label: c.name }))]} /></div>}
          <div className="scroll min-h-0 flex-1 px-5 pt-2 pb-6 max-md:max-h-[26rem]">
            {catalog && !matches.length && <Empty title={q ? `«${q.trim()}» غير موجود` : 'لا توجد منتجات هنا'}>{q ? 'اضغط «إضافة» ليُحفظ ويُختار.' : 'اكتب اسم المنتج في البحث ثم اختر «إضافة».'}</Empty>}
            {groups.map(({ c, items }) => (
              <div key={c.id} role="group" aria-label={c.name} className="mb-6 last:mb-0">
                {(cat === 'all' || q) && <h2 className="mb-3 text-[.975rem] font-medium text-soft">{c.name}</h2>}
                <div className="grid grid-cols-[repeat(auto-fill,minmax(7.25rem,1fr))] gap-4">
                  {items.map((p) => {
                    const n = lines.filter((l) => l.productId === p.id).length
                    return (
                      <button key={p.id} type="button" aria-label={p.name} aria-pressed={n > 0} onClick={() => tap(p)}
                        className={cx('relative min-h-17 rounded-[1.3rem] px-3 py-2 text-lg leading-snug font-medium break-words transition-shadow', n ? 'btn-pen text-white shadow-colour' : 'bg-desk shadow-soft active:shadow-pressed')}>
                        {p.name}
                        {n > 0 && <span aria-hidden className="absolute -end-1.5 -top-1.5 grid size-7 place-items-center rounded-full bg-desk text-[.9rem] font-bold text-red shadow-soft">{n > 1 ? n : <Check size={17} strokeWidth={3} />}</span>}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Selected items, keypad and save */}
        <aside className={cx('flex min-h-0 flex-col gap-4 md:order-3 md:col-start-2 md:row-span-2 md:row-start-1', byPrice ? 'order-2' : 'order-3')}>
          <div className="sheet p-4 max-md:hidden"><Keypad compact value={byPrice ? (active?.price ?? '') : amount} onChange={(v) => { if (!byPrice) { setError(null); setAmount(v) } else if (active) setPrice(active.key, v) }} /></div>
          <section aria-label="المنتجات المختارة" className="sheet flex min-h-28 flex-1 flex-col overflow-hidden">
            <h2 className="flex items-center justify-between px-5 pt-3.5 pb-2 text-lg font-semibold">المختارة <CountPill n={lines.length} label={`عدد المنتجات المختارة ${lines.length}`} /></h2>
            {lines.length ? (
              <ul className="scroll min-h-0 flex-1 divide-y divide-ruled ps-5 pe-1.5">
                {lines.map((l) => (
                  <li key={l.key} className="flex min-h-12 items-center">
                    <span className="min-w-0 flex-1 leading-snug font-medium break-words">{l.name}</span>
                    {byPrice && <AmountInput system={phone} label={`سعر ${l.name}`} value={l.price} autoFocus={activeKey === l.key} onFocus={() => setActiveKey(l.key)} onChange={(v) => setPrice(l.key, v)}
                      className={cx('my-1 min-h-10 w-20 rounded-xl bg-desk px-1 text-center font-semibold shadow-pressed outline-none', activeKey === l.key && 'ring-2 ring-pen/60')} />}
                    <button type="button" aria-label={`إضافة ${l.name} مرة أخرى`} onClick={() => append(l)} className="grid size-11 shrink-0 place-items-center rounded-2xl text-soft active:shadow-pressed"><Plus size={19} /></button>
                    <button type="button" aria-label={`إزالة ${l.name}`} onClick={() => remove(l.key)} className="grid size-11 shrink-0 place-items-center rounded-2xl text-danger active:shadow-pressed"><X size={21} /></button>
                  </li>
                ))}
              </ul>
            ) : <p className="px-5 pb-4 text-soft">{byPrice ? 'اختر منتجًا ثم اكتب سعره.' : 'المس المنتجات لإضافتها. اختياري ولا يغيّر المبلغ.'}</p>}
            {unpriced > 0 && total > 0 && <p className="px-5 py-2 text-[.95rem] text-soft">ما ليس له سعر لا يدخل في المجموع.</p>}
          </section>
          {error && <Notice tone="error">{error}</Notice>}
          {showNotes
            ? <textarea className="input shrink-0 resize-none" rows={2} maxLength={500} aria-label="ملاحظة" placeholder="ملاحظة" value={notes} onChange={(e) => setNotes(e.target.value)} />
            : <button type="button" className="btn btn-quiet !min-h-11 shrink-0 self-start !px-2" onClick={() => setShowNotes(true)}><StickyNote size={19} aria-hidden />إضافة ملاحظة</button>}
          <div className="shrink-0 px-1">
            <p className="flex justify-between gap-2"><span className="text-soft">الرصيد بعد التسجيل</span><Money fils={after} className="font-semibold" /></p>
            {willExceed && <p className="mt-1.5 flex justify-end"><OverLimitTag /></p>}
          </div>
          <button type="submit" disabled={busy || total === 0} className="btn btn-pen min-h-15 shrink-0 text-lg max-md:!hidden">{saveLabel}</button>
        </aside>

        <div className="sticky -bottom-px z-10 order-4 -mx-4 mt-auto -mb-4 rounded-t-[1.8rem] bg-desk p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] shadow-[0_-8px_18px_rgb(0_35_111/.12),inset_0_1.5px_0_#fff] md:hidden">
          <button type="submit" disabled={busy || total === 0} className="btn btn-pen min-h-14 w-full text-lg">{saveLabel} <Money fils={total} /></button>
        </div>
      </div>
    </form>
  )
}
