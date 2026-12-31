import fontkit from '@pdf-lib/fontkit'
import { PDFDocument, rgb, type PDFFont, type PDFPage, type RGB } from 'pdf-lib'
import { dayKey, formatDateTime, formatDay, formatDayNumeric, formatTime } from '../domain/dates'
import { BRAND, logoShapes } from '../domain/brand'
import { formatFils } from '../domain/money'
import type { Statement } from '../domain/statement'
import { visualRuns } from './bidi'

export interface PdfInput {
  storeName: string
  customer: { name: string; phone: string | null }
  statement: Statement
  /** First transaction day, used when the period has no start date. */
  firstDay: string | null
  generatedAt: number
  /** Text of the official logo SVG. */
  logoSvg: string
  fonts: { regular: ArrayBuffer | Uint8Array; bold: ArrayBuffer | Uint8Array }
}

const W = 595.28
const H = 841.89
const M = 40
const RIGHT = W - M
const hex = (h: string) => rgb(...([1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number]))
const INK = hex(BRAND.navy)
const SOFT = rgb(0.36, 0.42, 0.5)
const LINE = rgb(0.82, 0.86, 0.91)
const BAND = rgb(0.945, 0.96, 0.98)
const GREEN = rgb(0.07, 0.43, 0.3)

export async function buildStatementPdf(input: PdfInput): Promise<Uint8Array> {
  const { statement: st, customer } = input
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  const regular = await doc.embedFont(input.fonts.regular, { subset: true })
  const bold = await doc.embedFont(input.fonts.bold, { subset: true })
  const known = new Set(regular.getCharacterSet())
  // Emoji and other characters the font lacks are dropped instead of printing empty boxes.
  const safe = (s: string) => Array.from(s.replace(/\s+/g, ' ')).filter((c) => known.has(c.codePointAt(0)!)).join('')

  doc.setTitle(`كشف حساب ${customer.name}`)
  doc.setLanguage('ar')
  doc.setCreator(BRAND.name)
  doc.setCreationDate(new Date(input.generatedAt))

  let page: PDFPage
  let y = 0

  const width = (s: string, f: PDFFont, size: number) => visualRuns(safe(s)).reduce((w, r) => w + f.widthOfTextAtSize(r.text, size), 0)

  /** Draws one line. `x` is the right edge, the left edge, or the centre, depending on `align`. */
  function text(s: string, x: number, yy: number, o: { f?: PDFFont; size?: number; color?: RGB; align?: 'right' | 'left' | 'center' } = {}) {
    const f = o.f ?? regular
    const size = o.size ?? 10
    const runs = visualRuns(safe(s)).map((r) => ({ ...r, w: f.widthOfTextAtSize(r.text, size) }))
    const total = runs.reduce((a, r) => a + r.w, 0)
    let cx = o.align === 'left' ? x : o.align === 'center' ? x - total / 2 : x - total
    for (const r of runs) {
      page.drawText(r.text, { x: cx, y: yy, size, font: f, color: o.color ?? INK })
      cx += r.w
    }
  }

  function wrap(s: string, f: PDFFont, size: number, max: number): string[] {
    const lines: string[] = []
    let cur = ''
    for (let word of safe(s).split(' ').filter(Boolean)) {
      const next = cur ? `${cur} ${word}` : word
      if (width(next, f, size) <= max) { cur = next; continue }
      if (cur) lines.push(cur)
      while (width(word, f, size) > max && word.length > 1) {
        let n = word.length - 1
        while (n > 1 && width(word.slice(0, n), f, size) > max) n--
        lines.push(word.slice(0, n))
        word = word.slice(n)
      }
      cur = word
    }
    if (cur) lines.push(cur)
    return lines
  }

  const rule = (yy: number, color = LINE, thickness = 0.7) => page.drawLine({ start: { x: M, y: yy }, end: { x: RIGHT, y: yy }, thickness, color })
  const balanceText = (n: number) => (n < 0 ? `${formatFils(-n)} (له)` : formatFils(n))

  // Column edges, from the right: date | details | debt | payment | balance
  const COL = { date: RIGHT - 8, details: RIGHT - 92, debt: M + 208, paid: M + 138, balance: M + 8 }
  const DETAILS_W = COL.details - (COL.debt + 8)

  function tableHead() {
    page.drawRectangle({ x: M, y: y - 22, width: W - 2 * M, height: 22, color: INK })
    const o = { f: bold, size: 9.5, color: rgb(1, 1, 1) }
    text('التاريخ', COL.date, y - 15, o)
    text('البيان', COL.details, y - 15, o)
    text('دين', COL.debt, y - 15, o)
    text('دفعة', COL.paid, y - 15, o)
    text('الرصيد', COL.balance, y - 15, { ...o, align: 'left' })
    y -= 22
  }

  function newPage(first: boolean) {
    page = doc.addPage([W, H])
    y = H - M
    if (!first) {
      text(`كشف حساب ${customer.name}`, RIGHT, y - 10, { f: bold, size: 11 })
      y -= 24
      tableHead()
    }
  }
  const ensure = (h: number) => { if (y - h < M + 28) newPage(false) }

  newPage(true)

  // Heading
  text('كشف حساب عميل', RIGHT, y - 18, { f: bold, size: 20 })
  text(`تاريخ الإصدار ${formatDateTime(input.generatedAt)}`, RIGHT, y - 37, { size: 9, color: SOFT })
  if (input.storeName) text(input.storeName, RIGHT, y - 52, { f: bold, size: 10.5 })
  const { shapes, box } = logoShapes(input.logoSvg)
  const scale = 112 / box.w
  for (const s of shapes) page!.drawSvgPath(s.d, { x: M - box.x * scale, y: y + 4 + box.y * scale, scale, color: hex(s.fill) })
  y -= 62
  rule(y, INK, 1.4)
  y -= 22

  const nameLines = wrap(customer.name, bold, 14, 270)
  nameLines.forEach((l, i) => text(l, RIGHT, y - 4 - i * 19, { f: bold, size: 14 }))
  const under = y - 4 - nameLines.length * 19
  text(customer.phone ? `الهاتف: ${customer.phone.replace(/[\s-]/g, '')}` : 'الهاتف: غير مسجّل', RIGHT, under, { size: 10, color: SOFT })
  const fromDay = st.from ?? input.firstDay
  text('الفترة', M, y - 4, { size: 9.5, color: SOFT, align: 'left' })
  text(fromDay ? `من ${formatDay(fromDay)} إلى ${formatDay(st.to)}` : `حتى ${formatDay(st.to)}`, M, y - 21, { f: bold, size: 10.5, align: 'left' })
  y = under - 18

  // Summary: opening + debts - payments = closing
  const boxH = 54
  page!.drawRectangle({ x: M, y: y - boxH, width: W - 2 * M, height: boxH, color: BAND })
  const cells: [string, string, RGB][] = [
    ['الرصيد الافتتاحي', balanceText(st.openingFils), INK],
    ['مجموع الديون', formatFils(st.debtFils), INK],
    ['مجموع الدفعات', formatFils(st.paidFils), GREEN],
    ['الرصيد الختامي', balanceText(st.closingFils), INK],
  ]
  const cw = (W - 2 * M) / 4
  cells.forEach(([label, value, color], i) => {
    const cx = RIGHT - cw * i - cw / 2
    text(label, cx, y - 19, { size: 9, color: SOFT, align: 'center' })
    text(value, cx, y - 39, { f: bold, size: i === 3 ? 15 : 12.5, color, align: 'center' })
    if (i) page.drawLine({ start: { x: RIGHT - cw * i, y: y - 10 }, end: { x: RIGHT - cw * i, y: y - boxH + 10 }, thickness: 0.7, color: LINE })
  })
  y -= boxH + 8
  text('جميع المبالغ بالدينار الأردني', RIGHT, y - 8, { size: 8.5, color: SOFT })
  y -= 20

  // Transactions, oldest first
  tableHead()
  if (st.from !== null) {
    text(formatDayNumeric(st.from), COL.date, y - 16, { size: 9.5 })
    text('رصيد سابق قبل بداية الفترة', COL.details, y - 16, { size: 9.5, color: SOFT })
    text(balanceText(st.openingFils), COL.balance, y - 16, { f: bold, size: 9.5, align: 'left' })
    y -= 25
    rule(y)
  }
  if (!st.rows.length) {
    text('لا توجد عمليات خلال هذه الفترة.', W / 2, y - 24, { size: 10, color: SOFT, align: 'center' })
    y -= 38
    rule(y)
  }
  for (const { tx, balanceAfter } of st.rows) {
    const items = tx.items.map((i) => (i.priceFils === null ? i.name : `${i.name} (${formatFils(i.priceFils)})`)).join('، ')
    const body = [
      ...(items ? wrap(items, regular, 9, DETAILS_W) : []).map((s) => ({ s, color: INK })),
      ...(tx.notes ? wrap(`ملاحظة: ${tx.notes}`, regular, 8.5, DETAILS_W) : []).map((s) => ({ s, color: SOFT })),
    ]
    const h = Math.max(33, 23 + body.length * 13)
    ensure(h)
    text(formatDayNumeric(dayKey(tx.occurredAt)), COL.date, y - 15, { size: 9.5 })
    text(formatTime(tx.occurredAt), COL.date, y - 27, { size: 8.5, color: SOFT })
    text(tx.type === 'debt' ? 'دين' : 'دفعة', COL.details, y - 15, { f: bold, size: 9.5 })
    body.forEach((l, i) => text(l.s, COL.details, y - 28 - i * 13, { size: l.color === SOFT ? 8.5 : 9, color: l.color }))
    if (tx.type === 'debt') text(formatFils(tx.amountFils), COL.debt, y - 15, { f: bold, size: 9.5, color: INK })
    else text(formatFils(tx.amountFils), COL.paid, y - 15, { f: bold, size: 9.5, color: GREEN })
    text(balanceText(balanceAfter), COL.balance, y - 15, { f: bold, size: 9.5, align: 'left' })
    y -= h
    rule(y)
  }

  // Totals row
  ensure(64)
  page!.drawRectangle({ x: M, y: y - 26, width: W - 2 * M, height: 26, color: BAND })
  text('المجموع', COL.date, y - 17, { f: bold, size: 10 })
  text(formatFils(st.debtFils), COL.debt, y - 17, { f: bold, size: 10, color: INK })
  text(formatFils(st.paidFils), COL.paid, y - 17, { f: bold, size: 10, color: GREEN })
  text(balanceText(st.closingFils), COL.balance, y - 17, { f: bold, size: 10, align: 'left' })
  y -= 50
  text(`الرصيد المستحق في ${formatDay(st.to)}: ${balanceText(st.closingFils)} د.أ`, RIGHT, y, { f: bold, size: 12.5 })

  const pages = doc.getPages()
  pages.forEach((p, i) => {
    page = p
    rule(M + 12)
    text(`صفحة ${i + 1} من ${pages.length}`, W / 2, M - 2, { size: 8.5, color: SOFT, align: 'center' })
  })
  return doc.save()
}
