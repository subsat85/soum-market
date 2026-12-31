import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { PDFDocument } from 'pdf-lib'
import { expect, it } from 'vitest'
import { BRAND, logoShapes } from '../../src/domain/brand'
import { buildStatement } from '../../src/domain/statement'
import { dayStart } from '../../src/domain/dates'
import { visualRuns } from '../../src/pdf/bidi'
import { buildStatementPdf } from '../../src/pdf/statementPdf'
import type { Transaction } from '../../src/domain/types'

const font = (w: string) => new Uint8Array(readFileSync(`src/assets/fonts/IBMPlexSansArabic-${w}.ttf`))

it('orders mixed text for right-to-left printing', () => {
  // Brackets are mirrored, so they still enclose the number on paper: (1.250)
  expect(visualRuns('أرز (1.250)').map((r) => r.text)).toEqual(['(', '1.250', 'أرز )'])
  const r = visualRuns('المبلغ 10.500 دينار')
  expect(r.map((x) => x.text.trim())).toEqual(['دينار', '10.500', 'المبلغ'])
})

it('uses the official logo artwork unchanged', () => {
  const paths = (f: string) => [...readFileSync(f, 'utf8').matchAll(/<path d="([^"]+)" fill="([^"]+)"/g)].map((m) => [m[1], m[2]])
  const original = paths('docs/brand/soum-market-original.svg')
  expect(original).toHaveLength(10)
  expect(paths('src/assets/brand/soum-market-logo.svg')).toEqual(original)
  expect(paths('public/icons/favicon.svg')).toEqual(original)
  const { shapes, box } = logoShapes(readFileSync('src/assets/brand/soum-market-logo.svg', 'utf8'))
  expect(shapes.map((s) => [s.d, s.fill])).toEqual(original)
  expect(new Set(shapes.map((s) => s.fill))).toEqual(new Set([BRAND.navy, BRAND.red]))
  expect(box).toEqual({ x: -1098, y: -478, w: 2196, h: 1064 })
  const css = readFileSync('src/index.css', 'utf8')
  expect(css).toContain(`--color-navy: ${BRAND.navy}`)
  expect(css).toContain(`--color-red: ${BRAND.red}`)
})

it('creates a multi-page Arabic statement', async () => {
  const txs: Transaction[] = Array.from({ length: 45 }, (_, i) => ({
    id: `t${String(i).padStart(3, '0')}`, customerId: 'c', type: i % 4 === 3 ? 'payment' : 'debt', entryMode: i % 3 ? 'manual' : 'products', amountFils: 10_250 + i * 100,
    items: i % 4 === 3 ? [] : [{ productId: null, name: 'أرز بسمتي', priceFils: i % 3 ? null : 6_000 }, { productId: null, name: 'سكر', priceFils: i % 3 ? null : 4_250 }, { productId: null, name: 'شيبس Lay\'s 150g', priceFils: null }, ...(i % 7 ? [] : ['زيت ذرة', 'لبن', 'شاي', 'معكرونة'].map((name) => ({ productId: null, name, priceFils: null })))],
    notes: i % 5 ? '' : 'استلمها ابنه أحمد 😀 (رقم 12)', occurredAt: dayStart('2026-11-01') + i * 20 * 3_600_000, updatedAt: 0, deletedAt: null,
  }))
  const statement = buildStatement(txs, '2026-11-10', '2026-12-31')
  const bytes = await buildStatementPdf({ storeName: 'سوبرماركت النور', customer: { name: 'صهيب محمد عبد الله', phone: '079 123 4567' }, statement, firstDay: '2026-11-01', generatedAt: Date.UTC(2026, 11, 31, 9), logoSvg: readFileSync('src/assets/brand/soum-market-logo.svg', 'utf8'), fonts: { regular: font('Regular'), bold: font('SemiBold') } })
  mkdirSync('test-results', { recursive: true })
  writeFileSync('test-results/statement.pdf', bytes)
  const doc = await PDFDocument.load(bytes)
  expect(doc.getPageCount()).toBeGreaterThan(1)
  expect(bytes.length).toBeLessThan(400_000)
})
