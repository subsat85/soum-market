import { describe, expect, it } from 'vitest'
import { addDays, dayEnd, dayKey, dayStart, isDayKey, monthEnd, monthStart } from '../../src/domain/dates'
import { cleanAmountText, filsToInput, formatFils, isValidAmount, parseFils, sumFils } from '../../src/domain/money'
import { buildDaySummary, buildStatement } from '../../src/domain/statement'
import { matchScore, phoneKey, searchKey, whatsappNumber } from '../../src/domain/text'
import type { Transaction } from '../../src/domain/types'

describe('money', () => {
  it('parses text to whole fils', () => {
    expect(parseFils('10')).toBe(10_000)
    expect(parseFils('0.1')).toBe(100)
    expect(parseFils('1.005')).toBe(1_005)
    expect(parseFils('١٢٫٥')).toBe(12_500)
    expect(parseFils('12,5')).toBe(12_500)
    expect(parseFils('5.')).toBe(5_000)
  })
  it('rejects invalid values', () => {
    for (const s of ['', ' ', '-5', 'abc', '1.2345', '1e3', '1.2.3', '.', 'NaN', '٫٥']) expect(parseFils(s), s).toBeNull()
    for (const n of [0, -1, 1.5, NaN, Infinity, '5', null, 2e9]) expect(isValidAmount(n), String(n)).toBe(false)
  })
  it('adds without floating-point drift', () => {
    expect(0.1 + 0.2).not.toBe(0.3)
    expect(sumFils([parseFils('0.1')!, parseFils('0.2')!])).toBe(parseFils('0.3'))
    expect(sumFils(Array(1000).fill(parseFils('0.001')))).toBe(1000)
  })
  it('formats, and survives a round trip for every fils value', () => {
    expect(formatFils(1_234_567)).toBe('1,234.567')
    expect(formatFils(-20_050)).toBe('-20.050')
    for (let n = 0; n < 5000; n++) expect(parseFils(filsToInput(n))).toBe(n)
  })
  it('cleans typed text', () => {
    expect(cleanAmountText('٠٠٧٫٥')).toBe('7.5')
    expect(cleanAmountText('.5')).toBe('0.5')
    expect(cleanAmountText('1.23456')).toBe('1.234')
    expect(cleanAmountText('12د.أ')).toBe('12.')
  })
})

describe('text', () => {
  it('treats Arabic spelling variants as equal', () => {
    expect(searchKey('أحمد  الخَطيب')).toBe(searchKey('احمد الخطيب'))
    expect(searchKey('فاطمة')).toBe(searchKey('فاطمه'))
    expect(searchKey('مصطفى')).toBe(searchKey('مصطفي'))
  })
  it('matches partial names and phone numbers', () => {
    const c = { nameKey: searchKey('محمد عبد الله'), phoneKey: phoneKey('+962 79 123 4567') }
    expect(matchScore(c, 'عبد')).toBeGreaterThan(0)
    expect(matchScore(c, 'محمد الله')).toBeGreaterThan(0)
    expect(matchScore(c, '0791')).toBeGreaterThan(0)
    expect(matchScore(c, '٤٥٦٧')).toBeGreaterThan(0)
    for (const q of ['962791234567', '9627912', '00962791']) expect(matchScore(c, q)).toBeGreaterThan(0)
    expect(matchScore(c, 'خالد')).toBe(0)
    expect(matchScore(c, '0788')).toBe(0)
  })
  it('builds WhatsApp numbers', () => {
    expect(whatsappNumber('0791234567')).toBe('962791234567')
    expect(whatsappNumber('+962 79 123 4567')).toBe('962791234567')
    expect(whatsappNumber('00962791234567')).toBe('962791234567')
    expect(whatsappNumber('+966501234567')).toBe('966501234567')
    expect(whatsappNumber('123456')).toBeNull()
    expect(whatsappNumber(null)).toBeNull()
  })
})

describe('dates', () => {
  it('uses local day boundaries', () => {
    const s = dayStart('2026-03-15')
    expect(dayKey(s)).toBe('2026-03-15')
    expect(dayKey(s - 1)).toBe('2026-03-14')
    expect(dayKey(dayEnd('2026-03-15') - 1)).toBe('2026-03-15')
    expect(dayEnd('2026-12-31')).toBe(dayStart('2027-01-01'))
  })
  it('handles months and invalid days', () => {
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(monthStart('2026-01-10', -1)).toBe('2025-12-01')
    expect(monthEnd('2028-02-10')).toBe('2028-02-29')
    expect(isDayKey('2026-02-30')).toBe(false)
    expect(isDayKey('')).toBe(false)
  })
})

const tx = (type: 'debt' | 'payment', day: string, jod: number, extra: Partial<Transaction> = {}): Transaction => ({
  id: crypto.randomUUID(), customerId: 'c', type, entryMode: 'manual', amountFils: jod * 1000, items: [], notes: '',
  occurredAt: dayStart(day) + 3_600_000, updatedAt: 0, deletedAt: null, ...extra,
})

describe('statement', () => {
  const all = [tx('debt', '2026-01-10', 30), tx('payment', '2026-01-20', 10), tx('debt', '2026-02-05', 15), tx('payment', '2026-02-20', 5), tx('debt', '2026-03-01', 7)]
  it('computes opening and closing for a period', () => {
    const s = buildStatement(all, '2026-02-01', '2026-02-28')
    expect(s).toMatchObject({ openingFils: 20_000, debtFils: 15_000, paidFils: 5_000, closingFils: 30_000 })
    expect(s.rows.map((r) => r.balanceAfter)).toEqual([35_000, 30_000])
  })
  it('includes the first and last millisecond of the period only', () => {
    const edge = [
      tx('debt', '2026-02-01', 1, { occurredAt: dayStart('2026-02-01') - 1 }), tx('debt', '2026-02-01', 2, { occurredAt: dayStart('2026-02-01') }),
      tx('debt', '2026-02-01', 4, { occurredAt: dayEnd('2026-02-28') - 1 }), tx('debt', '2026-02-01', 8, { occurredAt: dayEnd('2026-02-28') }),
    ]
    expect(buildStatement(edge, '2026-02-01', '2026-02-28')).toMatchObject({ openingFils: 1000, debtFils: 6000, closingFils: 7000 })
  })
  it('ignores deleted records and handles empty periods', () => {
    const s = buildStatement([...all, tx('debt', '2026-02-07', 99, { deletedAt: 1 })], '2026-02-21', '2026-02-25')
    expect(s).toMatchObject({ openingFils: 30_000, debtFils: 0, paidFils: 0, closingFils: 30_000 })
  })
  it('chains: each closing equals the next opening, for random data', () => {
    let seed = 7
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n
    const data = Array.from({ length: 600 }, () => tx(rnd(3) ? 'debt' : 'payment', addDays('2026-01-01', rnd(360)), 0, { amountFils: rnd(90_000) + 1 }))
    let prev = 0
    for (let m = 0; m < 12; m++) {
      const from = monthStart('2026-01-01', m)
      const s = buildStatement(data, from, monthEnd(from))
      expect(s.openingFils).toBe(prev)
      if (s.rows.length) expect(s.rows.at(-1)!.balanceAfter).toBe(s.closingFils)
      prev = s.closingFils
    }
    expect(prev).toBe(buildStatement(data, null, '2026-12-31').closingFils)
  })
  it('summarises a day', () => {
    const s = buildDaySummary([tx('debt', '2026-01-01', 10), tx('debt', '2026-01-01', 5), tx('payment', '2026-01-01', 20), tx('debt', '2026-01-01', 100, { deletedAt: 5 })])
    expect(s).toMatchObject({ debtFils: 15_000, paidFils: 20_000, debtCount: 2, paidCount: 1, netFils: -5_000 })
  })
})
