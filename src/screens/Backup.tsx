import { Download, FileUp, ShieldCheck } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { createBackup, getLastBackupAt, markBackedUp, parseBackup, readAll, restoreBackup, summarize, type BackupSummary, type ParsedBackup } from '../data/backup'
import { verifyBalances } from '../data/transactions'
import { DEFAULT_CATALOG } from '../domain/catalog'
import { formatDateTime } from '../domain/dates'
import { canShareFile, downloadBlob, shareFile } from '../ui/files'
import { cx, Modal, Money, Notice, Page, Section, useSubmit, useToast } from '../ui/kit'

export async function exportBackup(): Promise<string> {
  const { json, fileName } = await createBackup()
  downloadBlob(new Blob([json], { type: 'application/json' }), fileName)
  await markBackedUp()
  return fileName
}

export default function Backup() {
  const last = useLiveQuery(getLastBackupAt)
  const input = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<{ file: ParsedBackup; current: BackupSummary } | null>(null)
  const [ready, setReady] = useState<File | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const ex = useSubmit()
  const im = useSubmit()
  const ck = useSubmit()
  const [check, setCheck] = useState<string | null>(null)
  useEffect(() => { void navigator.storage?.persisted?.().then(setPersisted).catch(() => {}) }, [])

  const pick = (f: File) => im.run(async () => {
    setDone(null)
    const file = await parseBackup(await f.text())
    setPending({ file, current: summarize(await readAll()) })
  })

  return (
    <Page title="النسخ الاحتياطي">
      <Notice tone="warn" className="mb-6">بياناتك محفوظة على هذا الجهاز فقط. مسح بيانات المواقع من إعدادات Safari، أو حذف التطبيق من الشاشة الرئيسية، يحذفها نهائيًا. النسخة الاحتياطية هي الطريقة الوحيدة لاستعادتها.</Notice>
      <div className="grid items-start gap-6 md:grid-cols-2">
        <Section title="تصدير نسخة">
          <div className="space-y-4 px-6 pt-3 pb-6">
            <p>ملف واحد يضم العملاء والمنتجات والديون والدفعات والإعدادات وسجل التعديلات.</p>
            <p className="text-soft">{last ? `آخر تصدير: ${formatDateTime(last)}` : 'لم تُصدّر أي نسخة من هذا الجهاز.'}</p>
            <button type="button" className="btn btn-pen w-full" disabled={ex.busy} onClick={() => ex.run(async () => {
              const { json, fileName } = await createBackup()
              const file = new File([json], fileName, { type: 'application/json' })
              downloadBlob(file, fileName)
              await markBackedUp()
              setReady(file)
            })}><Download size={20} aria-hidden />تصدير نسخة احتياطية</button>
            {ready && <Notice tone="ok">
              <p>جُهّز الملف <bdi className="break-all">{ready.name}</bdi>. تأكد من وجوده في «التنزيلات»، واحفظ نسخة خارج الجهاز.</p>
              {canShareFile(ready) && <button type="button" className="btn btn-plain mt-3" onClick={() => shareFile(ready, 'نسخة احتياطية')}>حفظ في مكان آخر</button>}
            </Notice>}
            {ex.error && <Notice tone="error">{ex.error}</Notice>}
            <p className="text-[.95rem] text-soft">الملف غير مشفّر ويحتوي على أسماء العملاء وأرقامهم، فاحفظه في مكان خاص. كلمة السر لا تُحفظ فيه.</p>
          </div>
        </Section>
        <Section title="استعادة نسخة">
          <div className="space-y-4 px-6 pt-3 pb-6">
            <p>يُفحص الملف أولًا، ثم ترى محتواه قبل استبدال أي شيء.</p>
            <input ref={input} type="file" accept=".json,application/json" className="hidden" aria-label="ملف النسخة الاحتياطية" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void pick(f) }} />
            <button type="button" className="btn btn-plain w-full" disabled={im.busy} onClick={() => input.current!.click()}><FileUp size={20} aria-hidden />{im.busy ? 'يجري فحص الملف' : 'اختيار ملف النسخة'}</button>
            {im.error && <Notice tone="error">{im.error}</Notice>}
            {done && <Notice tone="ok">{done}</Notice>}
          </div>
        </Section>
      </div>
      <Section title="سلامة البيانات" className="mt-6">
        <div className="space-y-4 px-6 pt-3 pb-6">
          <p>{persisted === true ? 'منح المتصفح هذا التطبيق تخزينًا دائمًا.' : 'لم يؤكد المتصفح التخزين الدائم. إضافة التطبيق إلى الشاشة الرئيسية تقلل احتمال حذف البيانات تلقائيًا.'}</p>
          <button type="button" className="btn btn-plain" disabled={ck.busy} onClick={() => ck.run(async () => { const r = await verifyBalances(); setCheck(r.repaired ? `فُحص ${r.checked} حساب، وصُحّح مجموع ${r.repaired} منها حسب العمليات المسجّلة.` : `فُحص ${r.checked} حساب، وكل الأرصدة مطابقة للعمليات.`) })}><ShieldCheck size={20} aria-hidden />فحص الأرصدة</button>
          {check && <Notice tone="ok">{check}</Notice>}
          {ck.error && <Notice tone="error">{ck.error}</Notice>}
        </div>
      </Section>
      {pending && <RestoreDialog {...pending} onClose={() => setPending(null)} onDone={(m) => { setPending(null); setDone(m) }} />}
    </Page>
  )
}

const DEFAULT_COUNT = DEFAULT_CATALOG.reduce((n, c) => n + c.products.length, 0)
const ROWS: [keyof BackupSummary, string][] = [['customers', 'العملاء'], ['products', 'المنتجات'], ['debts', 'الديون'], ['payments', 'الدفعات'], ['audit', 'سجل التعديلات']]

function RestoreDialog({ file, current, onClose, onDone }: { file: ParsedBackup; current: BackupSummary; onClose: () => void; onDone: (m: string) => void }) {
  const [sure, setSure] = useState(false)
  const { busy, error, run } = useSubmit()
  const toast = useToast()
  // The untouched ready-made catalogue is not the user's work, so it needs no extra confirmation.
  const hasData = current.customers > 0 || ![0, DEFAULT_COUNT].includes(current.products)
  return (
    <Modal title={hasData ? 'استبدال البيانات الحالية؟' : 'استعادة هذه النسخة؟'} onClose={onClose} busy={busy} width="36rem" footer={<>
      <button type="button" className={cx('btn flex-1', hasData ? 'btn-debt' : 'btn-pen')} disabled={busy || (hasData && !sure)} onClick={() => run(async () => { await restoreBackup(file); toast('اكتملت الاستعادة'); onDone(`استُعيدت نسخة ${formatDateTime(file.exportedAt)}: ${file.summary.customers} عميل، ${file.summary.debts} دين، ${file.summary.payments} دفعة.`) })}>{hasData ? 'استبدال البيانات' : 'استعادة النسخة'}</button>
      <button type="button" className="btn btn-plain" disabled={busy} onClick={onClose}>إلغاء</button>
    </>}>
      <div className="space-y-4">
        <p>الملف سليم، صُدّر في {formatDateTime(file.exportedAt)}.</p>
        <table className="w-full"><thead><tr className="text-soft"><th /><th className="py-1 text-left font-medium">الآن</th><th className="text-left font-medium">في الملف</th></tr></thead>
          <tbody className="divide-y divide-ruled border-y border-ruled">
            {ROWS.map(([k, l]) => <tr key={k}><th scope="row" className="py-2 text-right font-normal">{l}</th><td className="text-left">{current[k]}</td><td className="text-left font-semibold">{file.summary[k]}</td></tr>)}
            <tr><th scope="row" className="py-2 text-right font-normal">إجمالي الذمم</th><td className="text-left"><Money fils={current.balanceFils} /></td><td className="text-left font-semibold"><Money fils={file.summary.balanceFils} /></td></tr>
          </tbody></table>
        {hasData && <>
          <Notice tone="warn">ستُحذف كل البيانات الحالية وتحل محلها بيانات الملف. لا يمكن التراجع إلا إذا كانت لديك نسخة منها.</Notice>
          <button type="button" className="btn btn-plain w-full" disabled={busy} onClick={() => run(async () => { await exportBackup(); toast('جُهّزت نسخة من البيانات الحالية') })}><Download size={20} aria-hidden />تصدير البيانات الحالية أولًا</button>
          <label className="flex min-h-12 items-center gap-3 font-medium"><input type="checkbox" className="size-6 accent-pen" checked={sure} onChange={(e) => setSure(e.target.checked)} />أفهم أن بياناتي الحالية ستُستبدل</label>
        </>}
        {error && <Notice tone="error">{error}</Notice>}
      </div>
    </Modal>
  )
}
