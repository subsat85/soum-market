import { Check, Plus, Search, StickyNote, UserRound, X } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { db, newId } from '../data/db'
import { addProduct } from '../data/products'
import { createTransaction, updateTransaction } from '../data/transactions'
import { formatDateTime } from '../domain/dates'
import { AppError } from '../domain/errors'
import { filsToInput, formatFils, parseFils, sumFils } from '../domain/money'
import { searchKey } from '../domain/text'
import { balanceOf, type Customer, type EntryMode, type Transaction } from '../domain/types'
import { CustomerPicker, OverLimitTag } from '../ui/customers'
import { AmountInput, cx, Empty, Keypad, Money, Notice, Segmented, useSubmit, useToast } from '../ui/kit'
import { useApp } from '../ui/state'

interface Line { productId: string | null; name: string; price: string }
const keyOf = (l: { productId: string | null; name: string }) => l.productId ?? `name:${l.name}`

/** Phones use their own compact number pad for prices; the on-screen keypad would be out of view. */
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
  const [customerId, setCustomerId] = useState<string | null>(tx?.customerId ?? params.get('customer'))
  const [mode, setMode] = useState<EntryMode>(tx?.entryMode ?? 'manual')
  const [amount, setAmount] = useState(tx?.entryMode === 'manual' ? filsToInput(tx.amountFils) : '')
  const [lines, setLines] = useState<Line[]>(() => tx?.items.map((i) => ({ productId: i.productId, name: i.name, price: i.priceFils === null ? '' : filsToInput(i.priceFils) })) ?? [])
  const [activeKey, setActiveKey] = useState<string | null>(null)
  const [notes, setNotes] = useState(tx?.notes ?? '')
  const [showNotes, setShowNotes] = useState(!!tx?.notes)
  const [q, setQ] = useState('')
  const { busy, error, setError, run } = useSubmit()

  const products = useLiveQuery(() => db.products.toArray())
  const customer = customers?.find((c) => c.id === customerId && c.archivedAt === null) ?? (tx ? customers?.find((c) => c.id === customerId) : undefined)

  const tiles = useMemo(() => {
    const all = [...(products ?? [])].sort((a, b) => new Intl.Collator('ar').compare(a.name, b.name)).map((p) => ({ productId: p.id as string | null, name: p.name }))
    const known = new Set(all.map(keyOf))
    // Products removed from the catalogue still belong to the transaction being edited.
    const gone = lines.filter((l) => !known.has(keyOf(l))).map((l) => ({ productId: l.productId, name: l.name }))
    const k = searchKey(q)
    return [...gone, ...all].filter((t) => !k || searchKey(t.name).includes(k))
  }, [products, lines, q])
  const canAdd = q.trim() !== '' && !tiles.some((t) => searchKey(t.name) === searchKey(q))

  const byPrice = mode === 'products'
  const prices = lines.map((l) => (l.price ? parseFils(l.price) : null))
  const total = byPrice ? sumFils(prices.map((p) => p ?? 0)) : (parseFils(amount) ?? 0)
  const unpriced = byPrice ? prices.filter((p) => !p).length : 0
  const active = lines.find((l) => keyOf(l) === activeKey)

  const setPrice = (key: string, price: string) => { setError(null); setLines((ls) => ls.map((l) => (keyOf(l) === key ? { ...l, price } : l))) }
  const remove = (key: string) => { setLines((ls) => ls.filter((l) => keyOf(l) !== key)); if (activeKey === key) setActiveKey(null) }
  const tap = (t: { productId: string | null; name: string }) => {
    const key = keyOf(t)
    const has = lines.some((l) => keyOf(l) === key)
    if (has && !byPrice) return remove(key)
    if (!has) setLines((ls) => [...ls, { ...t, price: '' }])
    setActiveKey(key)
  }
  const addNew = () => run(async () => {
    const { product } = await addProduct(q)
    setQ('')
    if (!lines.some((l) => l.productId === product.id)) setLines((ls) => [...ls, { productId: product.id, name: product.name, price: '' }])
    setActiveKey(product.id)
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
    <div className="scroll h-full"><div className="mx-auto max-w-3xl px-4 py-5 md:px-6 md:py-6">
      <h1 className="text-2xl font-bold md:text-[1.75rem]">تسجيل دين</h1>
      <p className="mt-1 mb-4 text-soft">على مَن تريد تسجيل الدين؟</p>
      <CustomerPicker large limit={8} onPick={(c: Customer) => setCustomerId(c.id)} />
    </div></div>
  )

  const after = balanceOf(customer) - (tx?.amountFils ?? 0) + total
  const willExceed = settings.alertEnabled && after > settings.alertThresholdFils
  const saveLabel = tx ? 'حفظ التعديل' : 'تسجيل الدين'

  return (
    <form className="scroll h-full md:overflow-hidden" onSubmit={(e) => { e.preventDefault(); void save() }}>
      <div className="flex min-h-full flex-col gap-4 p-4 md:grid md:h-full md:grid-cols-[minmax(0,1fr)_20.5rem] md:grid-rows-[auto_minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-5 lg:p-5">

        <header className="sheet order-1 flex items-center gap-3 px-4 py-3 md:col-start-1">
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-pen-wash text-pen"><UserRound size={24} aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-xl font-bold"><span className="font-medium text-soft">{tx ? 'تعديل دين على' : 'دين على'}</span> {customer.name}</h1>
            <p className="text-[.95rem] text-soft">{tx ? formatDateTime(tx.occurredAt) : <>رصيده الحالي <Money fils={balanceOf(customer)} className="font-semibold text-ink" /> د.أ</>}</p>
          </div>
          {!tx && <button type="button" className="btn btn-plain !px-4" onClick={() => setCustomerId(null)}>تغيير</button>}
        </header>

        <section aria-label="المنتجات" className={cx('sheet flex min-h-0 flex-col md:order-2 md:col-start-1 md:row-start-2', byPrice ? 'order-2' : 'order-3')}>
          <div className="flex gap-2 border-b border-ruled p-3">
            <div className="relative flex-1">
              <Search size={20} aria-hidden className="pointer-events-none absolute inset-y-0 start-4 my-auto text-soft" />
              <input className="input !ps-12" value={q} onChange={(e) => setQ(e.target.value)} enterKeyHint="done" autoComplete="off" aria-label="ابحث عن منتج أو أضف جديدًا" placeholder="ابحث عن منتج أو أضف جديدًا"
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (canAdd) void addNew(); else if (q && tiles.length === 1) { tap(tiles[0]); setQ('') } } }} />
            </div>
            {canAdd && <button type="button" className="btn btn-pen !px-4" disabled={busy} onClick={addNew}><Plus size={20} aria-hidden />إضافة</button>}
          </div>
          <div className="scroll min-h-0 flex-1 p-3 max-md:max-h-80">
            {!byPrice && tiles.length > 0 && <p className="mb-2.5 px-1 text-[.95rem] text-soft">اختياري: اختر المنتجات لتظهر في السجل. لا تؤثر في المبلغ.</p>}
            {byPrice && tiles.length > 0 && <p className="mb-2.5 px-1 text-[.95rem] text-soft">اختر المنتج ثم اكتب سعره. المجموع يُحسب تلقائيًا.</p>}
            {products && !tiles.length && !canAdd && <Empty title="قائمة المنتجات فارغة">اكتب اسم منتج في الأعلى ثم اختر «إضافة».</Empty>}
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(8.75rem,1fr))] gap-2.5">
              {tiles.map((t) => {
                const key = keyOf(t)
                const line = lines.find((l) => keyOf(l) === key)
                const isActive = byPrice && activeKey === key
                return (
                  <li key={key} className={cx('relative flex min-h-17 flex-col justify-center rounded-xl border-2 transition-colors', isActive ? 'border-pen bg-pen-wash' : line ? 'border-pen/45 bg-pen-wash' : 'border-ruled')}>
                    <button type="button" aria-pressed={!!line} onClick={() => tap(t)} className={cx('min-h-11 w-full flex-1 px-3 py-2 text-right leading-snug font-medium break-words', line && 'pe-11')}>{t.name}</button>
                    {line && byPrice && (
                      <AmountInput system={isPhone()} label={`سعر ${t.name}`} value={line.price} autoFocus={isActive} onFocus={() => setActiveKey(key)} onChange={(v) => setPrice(key, v)}
                        className="mx-2 mb-2 min-h-10 w-[calc(100%-1rem)] rounded-lg border border-ruled bg-sheet px-2 text-center text-lg font-bold" />
                    )}
                    {line && (byPrice
                      ? <button type="button" aria-label={`إزالة ${t.name}`} onClick={() => remove(key)} className="absolute end-0 top-0 grid size-11 place-items-center text-soft"><X size={20} /></button>
                      : <Check size={22} aria-hidden className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-pen" />)}
                  </li>
                )
              })}
            </ul>
          </div>
        </section>

        <section aria-label="المبلغ" className={cx('sheet flex flex-col gap-3 p-4 md:order-3 md:col-start-2 md:row-span-2 md:row-start-1 md:min-h-0', byPrice ? 'order-3' : 'order-2')}>
          <Segmented label="طريقة الإدخال" value={mode} onChange={switchMode} options={[{ value: 'manual', label: 'مبلغ مباشر' }, { value: 'products', label: 'من المنتجات' }]} />
          <div className="text-center">
            {byPrice
              ? <div className="grid min-h-19 place-items-center rounded-xl bg-debt-wash" aria-live="polite"><Money fils={total} unit className="text-4xl font-bold text-debt" /></div>
              : <AmountInput label="مبلغ الدين بالدينار" autoFocus value={amount} onChange={(v) => { setError(null); setAmount(v) }} className="block min-h-19 w-full rounded-xl border-2 border-transparent bg-debt-wash text-center text-4xl font-bold text-debt outline-none placeholder:text-debt/35 focus:border-debt/50" />}
          </div>
          <div className="scroll min-h-0 flex-1 text-[.975rem]">
            <p className="flex justify-between gap-2"><span className="text-soft">الرصيد بعد التسجيل</span><Money fils={after} className="font-bold" /></p>
            {willExceed && <p className="mt-1 flex justify-end"><OverLimitTag /></p>}
            {lines.length > 0 && <ul className="mt-2 border-t border-ruled pt-2">{lines.map((l, i) => <li key={keyOf(l)} className="flex justify-between gap-3 py-0.5"><span className="truncate">{l.name}</span>{byPrice && (prices[i] ? <Money fils={prices[i]!} /> : <span className="shrink-0 text-soft">بدون سعر</span>)}</li>)}</ul>}
            {unpriced > 0 && total > 0 && <p className="mt-1 text-soft">المنتجات بدون سعر لا تدخل في المجموع.</p>}
          </div>
          {error && <Notice tone="error">{error}</Notice>}
          {showNotes
            ? <textarea className="input !min-h-12 resize-none" rows={2} maxLength={500} aria-label="ملاحظة" placeholder="ملاحظة" value={notes} onChange={(e) => setNotes(e.target.value)} />
            : <button type="button" className="btn btn-quiet !min-h-11 self-start !px-2" onClick={() => setShowNotes(true)}><StickyNote size={19} aria-hidden />إضافة ملاحظة</button>}
          <div className={cx(byPrice && 'max-md:hidden')}><Keypad value={byPrice ? (active?.price ?? '') : amount} onChange={(v) => { if (!byPrice) { setError(null); setAmount(v) } else if (active) setPrice(keyOf(active), v) }} /></div>
          {byPrice && !active && <p className="text-center text-[.95rem] max-md:hidden text-soft">اختر منتجًا لإدخال سعره</p>}
          <button type="submit" disabled={busy || total === 0} className="btn btn-pen min-h-14 text-lg max-md:hidden">{saveLabel}</button>
        </section>

        <div className="sticky -bottom-4 z-10 order-4 -mx-4 -mb-4 border-t border-ruled bg-sheet p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] md:hidden">
          <button type="submit" disabled={busy || total === 0} className="btn btn-pen min-h-14 w-full text-lg">{saveLabel} <Money fils={total} /></button>
        </div>
      </div>
    </form>
  )
}
