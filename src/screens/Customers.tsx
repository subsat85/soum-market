import { UserPlus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { balanceOf, isOverLimit, type Customer } from '../domain/types'
import { CustomerForm, CustomerRow, SearchField } from '../ui/customers'
import { cx, Empty } from '../ui/kit'
import { byName, byRecent, searchCustomers, useApp } from '../ui/state'
import Account from './Account'

const FILTERS = [['all', 'الكل'], ['debt', 'عليهم ذمم'], ['over', 'تجاوزوا الحد'], ['archived', 'المؤرشفون']] as const
type Filter = (typeof FILTERS)[number][0]
const PAGE = 60

/** iPad landscape: list and account side by side. Narrower screens: one at a time. */
export default function Customers() {
  const { customers, settings } = useApp()
  const { id } = useParams()
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const filter = (params.get('filter') ?? 'all') as Filter
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<'name' | 'balance' | 'recent'>('name')
  const [adding, setAdding] = useState(false)
  const [limit, setLimit] = useState(PAGE)
  useEffect(() => setLimit(PAGE), [q, filter, sort])

  const list = useMemo(() => {
    const base = (customers ?? []).filter((c) =>
      filter === 'archived' ? c.archivedAt !== null : c.archivedAt === null && (filter === 'debt' ? balanceOf(c) > 0 : filter === 'over' ? isOverLimit(c, settings) : true))
    if (q.trim()) return searchCustomers(base, q)
    const by = { name: byName, recent: byRecent, balance: (a: Customer, b: Customer) => balanceOf(b) - balanceOf(a) || byName(a, b) }
    return base.sort(by[filter === 'debt' || filter === 'over' ? 'balance' : sort])
  }, [customers, filter, q, sort, settings])

  useEffect(() => { document.querySelector('[data-list] [aria-current]')?.scrollIntoView({ block: 'nearest' }) }, [id, !customers])

  const open = (cid: string) => nav(`/customers/${cid}${filter === 'all' ? '' : `?filter=${filter}`}`)

  return (
    <div className="flex h-full">
      <section aria-label="قائمة العملاء" className={cx('flex h-full w-full flex-col lg:w-[22rem] lg:shrink-0 lg:py-5 lg:ps-1', id && 'max-lg:hidden')}>
        <div className="space-y-4 px-5 pt-5 pb-4 lg:px-3 lg:pt-1">
          <div className="flex items-center justify-between"><h1 className="text-[1.75rem] font-semibold">العملاء</h1><button type="button" className="btn btn-pen !px-4" onClick={() => setAdding(true)}><UserPlus size={20} aria-hidden />عميل جديد</button></div>
          <SearchField value={q} onChange={setQ} />
          <div className="flex gap-2">
            <select aria-label="تصفية" className="input flex-1 !px-3" value={filter} onChange={(e) => setParams(e.target.value === 'all' ? {} : { filter: e.target.value }, { replace: true })}>{FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            {(filter === 'all' || filter === 'archived') && <select aria-label="ترتيب" className="input flex-1 !px-3" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}><option value="name">حسب الاسم</option><option value="balance">الأعلى ذمة</option><option value="recent">آخر زيارة</option></select>}
          </div>
        </div>
        <div data-list className="scroll mx-4 mb-4 min-h-0 flex-1 rounded-[1.8rem] shadow-pressed lg:mx-2 lg:mb-0">
          <ul className="divide-y divide-ruled overflow-hidden">{list.slice(0, limit).map((c) => <li key={c.id}><CustomerRow c={c} selected={c.id === id} onSelect={() => open(c.id)} /></li>)}</ul>
          {list.length > limit && <button type="button" className="btn btn-quiet w-full" onClick={() => setLimit((n) => n + PAGE)}>عرض المزيد ({list.length - limit})</button>}
          {customers && !list.length && <Empty title={q ? `لا نتائج لـ «${q}»` : filter === 'all' ? 'لا يوجد عملاء بعد' : filter === 'archived' ? 'الأرشيف فارغ' : 'لا أحد ضمن هذه التصفية'}>{filter === 'all' && !q && 'أضف أول عميل من زر «عميل جديد».'}</Empty>}
        </div>
      </section>
      <div className={cx('h-full min-w-0 flex-1', !id && 'max-lg:hidden')}>
        {id ? <Account key={id} id={id} /> : <div className="grid h-full place-items-center"><Empty title="اختر عميلًا لعرض حسابه" /></div>}
      </div>
      {adding && <CustomerForm initialText={list.length ? '' : q} onClose={() => setAdding(false)} onSaved={(c) => { setAdding(false); setQ(''); open(c.id) }} />}
    </div>
  )
}
