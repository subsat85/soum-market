import { FolderPen, Pencil, Plus, Trash2 } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { db } from '../data/db'
import { addMissingDefaults, addProduct, deleteCategory, deleteProduct, reorderCategories, reorderProducts, saveCategory, updateProduct } from '../data/products'
import { byOrder } from '../domain/catalog'
import { errorMessage } from '../domain/errors'
import { searchKey } from '../domain/text'
import type { Category, Product } from '../domain/types'
import { SearchField } from '../ui/customers'
import { Chips, Confirm, CountPill, cx, Empty, Field, Modal, Notice, Page, useSubmit, useToast } from '../ui/kit'
import { SortableList } from '../ui/Sortable'

export default function Products() {
  const data = useLiveQuery(async () => ({ products: (await db.products.toArray()).sort(byOrder), categories: (await db.categories.toArray()).sort(byOrder) }))
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('all')
  const [edit, setEdit] = useState<Product | 'new' | null>(null)
  const [del, setDel] = useState<Product | null>(null)
  const [cats, setCats] = useState(false)
  const toast = useToast()
  const groups = useMemo(() => {
    const k = searchKey(q)
    return (data?.categories ?? []).filter((c) => k || cat === 'all' || c.id === cat)
      .map((c) => ({ c, items: data!.products.filter((p) => p.categoryId === c.id && (!k || p.nameKey.includes(k))) }))
      .filter((g) => !k || g.items.length)
  }, [data, q, cat])
  if (!data) return null
  const act = (fn: () => Promise<unknown>) => fn().catch((e) => toast(errorMessage(e)))

  return (
    <Page wide title="المنتجات" actions={<>
      <button type="button" className="btn btn-plain" onClick={() => setCats(true)}><FolderPen size={20} aria-hidden />الأقسام</button>
      <button type="button" className="btn btn-pen" onClick={() => setEdit('new')}><Plus size={22} aria-hidden />منتج جديد</button>
    </>}>
      <SearchField value={q} onChange={setQ} placeholder="ابحث عن منتج" />
      {!q && <div className="mt-4"><Chips label="الأقسام" value={cat} onChange={setCat} options={[{ value: 'all', label: 'الكل' }, ...data.categories.map((c) => ({ value: c.id, label: c.name }))]} /></div>}
      <p className="mb-1 ps-1 text-soft">{q ? 'امسح البحث لتغيير الترتيب.' : 'اسحب من المقبض لتغيير الترتيب. المنتج المتوقف لا يظهر عند تسجيل الدين.'}</p>
      <div className="space-y-7">
        {groups.map(({ c, items }) => (
          <section key={c.id} aria-label={c.name}>
            <h2 className="mt-4 mb-3 flex items-center gap-3 ps-1 text-xl font-semibold">{c.name}<CountPill n={items.length} /></h2>
            {items.length ? (
              <SortableList items={items} label={c.name} disabled={!!q} onReorder={(ids) => void act(() => reorderProducts(c.id, ids))} className="grid gap-4 lg:grid-cols-2">
                {(p) => <>
                  <span className={cx('min-w-0 flex-1 text-lg leading-snug font-medium break-words', !p.active && 'text-soft line-through decoration-1')}>{p.name}</span>
                  <input type="checkbox" role="switch" className="switch mx-1" aria-label={`إظهار ${p.name}`} checked={p.active} onChange={(e) => void act(() => updateProduct(p.id, { active: e.target.checked }))} />
                  <button type="button" aria-label={`تعديل ${p.name}`} className="grid size-11 place-items-center rounded-2xl text-pen active:shadow-pressed" onClick={() => setEdit(p)}><Pencil size={20} /></button>
                  <button type="button" aria-label={`حذف ${p.name}`} className="grid size-11 place-items-center rounded-2xl text-danger active:shadow-pressed" onClick={() => setDel(p)}><Trash2 size={20} /></button>
                </>}
              </SortableList>
            ) : <p className="well px-6 py-5 text-soft">لا توجد منتجات في هذا القسم.</p>}
          </section>
        ))}
        {!groups.length && <Empty title={`لا يوجد منتج باسم «${q.trim()}»`}>أضفه من زر «منتج جديد».</Empty>}
      </div>
      {edit && <ProductForm product={edit === 'new' ? undefined : edit} initialName={edit === 'new' && !groups.length ? q.trim() : ''} categories={data.categories} categoryId={cat === 'all' ? undefined : cat} onClose={() => setEdit(null)} onDone={(m) => { setEdit(null); setQ(''); toast(m) }} />}
      {del && <Confirm title={`حذف «${del.name}»؟`} action="حذف المنتج" onClose={() => setDel(null)} onConfirm={async () => { await deleteProduct(del.id); toast('حُذف المنتج'); setDel(null) }}><p>يُحذف من القائمة فقط. الديون السابقة التي تحتوي عليه تبقى كما هي. إذا أردت إخفاءه مؤقتًا فأوقفه بدل حذفه.</p></Confirm>}
      {cats && <Categories categories={data.categories} products={data.products} onClose={() => setCats(false)} />}
    </Page>
  )
}

function ProductForm({ product, initialName, categories, categoryId, onClose, onDone }: { product?: Product; initialName: string; categories: Category[]; categoryId?: string; onClose: () => void; onDone: (message: string) => void }) {
  const [name, setName] = useState(product?.name ?? initialName)
  const [cat, setCat] = useState(product?.categoryId ?? categoryId ?? categories[0]?.id ?? '')
  const { busy, error, run } = useSubmit()
  const save = () => run(async () => {
    if (product) { await updateProduct(product.id, { name, categoryId: cat }); onDone('حُفظ المنتج'); return }
    const { product: p, existed } = await addProduct(name, cat)
    onDone(existed ? `«${p.name}» موجود في القائمة` : `أُضيف «${p.name}»`)
  })
  return (
    <Modal title={product ? 'تعديل المنتج' : 'منتج جديد'} onClose={onClose} busy={busy} width="30rem" footer={<><button type="submit" form="product-form" disabled={busy} className="btn btn-pen flex-1">{product ? 'حفظ التعديل' : 'إضافة المنتج'}</button><button type="button" className="btn btn-plain" onClick={onClose}>إلغاء</button></>}>
      <form id="product-form" className="space-y-5" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <Field label="اسم المنتج">{(f) => <input id={f} data-autofocus className="input" maxLength={60} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label="القسم">{(f) => <select id={f} className="input" value={cat} onChange={(e) => setCat(e.target.value)}>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</Field>
        {product && <p className="text-soft">الاسم الجديد يُستخدم في العمليات القادمة. السجلات السابقة تحتفظ بالاسم القديم.</p>}
        {error && <Notice tone="error">{error}</Notice>}
      </form>
    </Modal>
  )
}

function Categories({ categories, products, onClose }: { categories: Category[]; products: Product[]; onClose: () => void }) {
  const [editing, setEditing] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [fresh, setFresh] = useState('')
  const { busy, error, setError, run } = useSubmit()
  const toast = useToast()
  return (
    <Modal title="أقسام المنتجات" onClose={onClose} busy={busy} width="36rem">
      <form className="mb-5 flex gap-3" onSubmit={(e) => { e.preventDefault(); void run(async () => { await saveCategory(null, fresh); setFresh('') }) }}>
        <input className="input flex-1" aria-label="اسم القسم الجديد" placeholder="اسم قسم جديد" maxLength={60} value={fresh} onChange={(e) => { setFresh(e.target.value); setError(null) }} />
        <button type="submit" className="btn btn-pen" disabled={busy || !fresh.trim()}>إضافة</button>
      </form>
      {error && <Notice tone="error" className="mb-5">{error}</Notice>}
      <SortableList items={categories} label="ترتيب الأقسام" onReorder={(ids) => void run(() => reorderCategories(ids))} className="space-y-3.5">
        {(c) => editing === c.id ? (
          <form className="flex min-w-0 flex-1 gap-2 py-2" onSubmit={(e) => { e.preventDefault(); void run(async () => { await saveCategory(c.id, name); setEditing(null) }) }}>
            <input className="input min-w-0 flex-1" aria-label="اسم القسم" autoFocus maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /><button type="submit" className="btn btn-pen !px-4" disabled={busy}>حفظ</button>
          </form>
        ) : <>
          <span className="min-w-0 flex-1 text-lg font-medium">{c.name}</span>
          <CountPill n={products.filter((p) => p.categoryId === c.id).length} />
          <button type="button" aria-label={`تعديل ${c.name}`} className="grid size-11 place-items-center rounded-2xl text-pen active:shadow-pressed" onClick={() => { setEditing(c.id); setName(c.name); setError(null) }}><Pencil size={20} /></button>
          <button type="button" aria-label={`حذف ${c.name}`} className="grid size-11 place-items-center rounded-2xl text-danger active:shadow-pressed" onClick={() => run(() => deleteCategory(c.id))}><Trash2 size={20} /></button>
        </>}
      </SortableList>
      <button type="button" className="btn btn-quiet mt-5 w-full" disabled={busy} onClick={() => run(async () => { const n = await addMissingDefaults(); toast(n ? `أُضيفت المنتجات الناقصة: ${n}` : 'كل المنتجات الجاهزة موجودة') })}>إضافة المنتجات الجاهزة الناقصة</button>
    </Modal>
  )
}
