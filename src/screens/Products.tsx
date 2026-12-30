import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { db } from '../data/db'
import { addProduct, deleteProduct, renameProduct } from '../data/products'
import { searchKey } from '../domain/text'
import type { Product } from '../domain/types'
import { Confirm, Empty, Field, Modal, Notice, Page, useSubmit, useToast } from '../ui/kit'

export default function Products() {
  const products = useLiveQuery(() => db.products.toArray())
  const [text, setText] = useState('')
  const [edit, setEdit] = useState<Product | null>(null)
  const [del, setDel] = useState<Product | null>(null)
  const { busy, error, setError, run } = useSubmit()
  const toast = useToast()
  const list = useMemo(() => { const k = searchKey(text); return (products ?? []).filter((p) => !k || p.nameKey.includes(k)).sort((a, b) => new Intl.Collator('ar').compare(a.name, b.name)) }, [products, text])

  return (
    <Page title="المنتجات">
      <form className="flex gap-2.5" onSubmit={(e) => { e.preventDefault(); void run(async () => { const { product, existed } = await addProduct(text); setText(''); toast(existed ? `«${product.name}» موجود في القائمة` : `أُضيف «${product.name}»`) }) }}>
        <input className="input flex-1" value={text} maxLength={60} autoComplete="off" enterKeyHint="done" aria-label="اسم المنتج" placeholder="اكتب اسم منتج للبحث أو الإضافة" onChange={(e) => { setText(e.target.value); setError(null) }} />
        <button type="submit" className="btn btn-pen" disabled={busy || !text.trim()}><Plus size={20} aria-hidden />إضافة</button>
      </form>
      {error && <Notice tone="error" className="mt-3">{error}</Notice>}
      <div className="sheet mt-4 overflow-hidden">
        {products && !list.length ? <Empty title={text ? 'غير موجود في القائمة' : 'قائمة المنتجات فارغة'}>{text ? `اضغط «إضافة» لحفظ «${text.trim()}».` : 'أضف المنتجات التي تبيعها كثيرًا بالدين، مثل الأرز والسكر.'}</Empty> : (
          <ul className="grid md:grid-cols-2 md:gap-x-px md:bg-ruled">
            {list.map((p) => (
              <li key={p.id} className="flex min-h-15 items-center gap-1 border-b border-ruled bg-sheet ps-5 pe-1.5">
                <span className="min-w-0 flex-1 font-medium break-words">{p.name}</span>
                <button type="button" aria-label={`تعديل ${p.name}`} className="grid size-12 place-items-center rounded-xl text-pen active:bg-pen-wash" onClick={() => setEdit(p)}><Pencil size={20} /></button>
                <button type="button" aria-label={`حذف ${p.name}`} className="grid size-12 place-items-center rounded-xl text-debt active:bg-debt-wash" onClick={() => setDel(p)}><Trash2 size={20} /></button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {edit && <Rename product={edit} onClose={() => setEdit(null)} />}
      {del && <Confirm title={`حذف «${del.name}»؟`} action="حذف المنتج" onClose={() => setDel(null)} onConfirm={async () => { await deleteProduct(del.id); toast('حُذف المنتج'); setDel(null) }}><p>يُحذف من القائمة فقط. الديون السابقة التي تحتوي عليه تبقى كما هي.</p></Confirm>}
    </Page>
  )
}

function Rename({ product, onClose }: { product: Product; onClose: () => void }) {
  const [name, setName] = useState(product.name)
  const { busy, error, run } = useSubmit()
  const toast = useToast()
  return (
    <Modal title="تعديل اسم المنتج" onClose={onClose} busy={busy} width="28rem" footer={<><button type="submit" form="rename" disabled={busy} className="btn btn-pen flex-1">حفظ الاسم</button><button type="button" className="btn btn-plain" onClick={onClose}>إلغاء</button></>}>
      <form id="rename" className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(async () => { await renameProduct(product.id, name); toast('حُفظ الاسم'); onClose() }) }}>
        <Field label="اسم المنتج">{(f) => <input id={f} data-autofocus className="input" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <p className="text-soft">الاسم الجديد يُستخدم في العمليات القادمة. السجلات السابقة تحتفظ بالاسم القديم.</p>
        {error && <Notice tone="error">{error}</Notice>}
      </form>
    </Modal>
  )
}
