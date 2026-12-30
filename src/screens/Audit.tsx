import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { db } from '../data/db'
import { Empty, Page } from '../ui/kit'
import { AuditRow } from '../ui/transactions'

export default function Audit() {
  const [limit, setLimit] = useState(50)
  const data = useLiveQuery(async () => ({ total: await db.audit.count(), rows: await db.audit.orderBy('at').reverse().limit(limit).toArray() }), [limit])
  return (
    <Page title="سجل التعديلات">
      <p className="-mt-3 mb-4 text-soft">كل تعديل أو حذف مع القيمة السابقة والجديدة ووقت التغيير.</p>
      {data && <div className="sheet overflow-hidden">
        {data.rows.length ? <div className="divide-y divide-ruled">{data.rows.map((a) => <AuditRow key={a.id} a={a} withLabel />)}</div> : <Empty title="لا توجد تعديلات بعد" />}
        {data.total > data.rows.length && <button type="button" className="btn btn-quiet w-full border-t border-ruled" onClick={() => setLimit((n) => n + 50)}>عرض تعديلات أقدم</button>}
      </div>}
    </Page>
  )
}
