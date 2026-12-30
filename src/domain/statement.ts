import { dayEnd, dayStart, type DayKey } from './dates'
import type { Transaction } from './types'

export interface StatementRow { tx: Transaction; balanceAfter: number }

export interface Statement {
  from: DayKey | null
  to: DayKey
  openingFils: number
  debtFils: number
  paidFils: number
  closingFils: number
  /** Oldest first. */
  rows: StatementRow[]
}

export const byTime = (a: Transaction, b: Transaction) => a.occurredAt - b.occurredAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
const signed = (t: Transaction) => (t.type === 'debt' ? t.amountFils : -t.amountFils)

/**
 * Opening = everything before the first day of the period.
 * Closing = opening + debts in the period - payments in the period.
 * Deleted transactions are ignored. `from: null` starts at the beginning of the account.
 */
export function buildStatement(all: Transaction[], from: DayKey | null, to: DayKey): Statement {
  const start = from === null ? -Infinity : dayStart(from)
  const end = dayEnd(to)
  let openingFils = 0
  let debtFils = 0
  let paidFils = 0
  const inside: Transaction[] = []
  for (const t of all) {
    if (t.deletedAt !== null || t.occurredAt >= end) continue
    if (t.occurredAt < start) openingFils += signed(t)
    else inside.push(t)
  }
  inside.sort(byTime)
  let running = openingFils
  const rows = inside.map((tx) => {
    if (tx.type === 'debt') debtFils += tx.amountFils
    else paidFils += tx.amountFils
    running += signed(tx)
    return { tx, balanceAfter: running }
  })
  return { from, to, openingFils, debtFils, paidFils, closingFils: openingFils + debtFils - paidFils, rows }
}

export interface DaySummary { debtFils: number; paidFils: number; debtCount: number; paidCount: number; netFils: number; txs: Transaction[] }

export function buildDaySummary(txs: Transaction[]): DaySummary {
  const live = txs.filter((t) => t.deletedAt === null).sort((a, b) => byTime(b, a))
  const s: DaySummary = { debtFils: 0, paidFils: 0, debtCount: 0, paidCount: 0, netFils: 0, txs: live }
  for (const t of live) {
    if (t.type === 'debt') { s.debtFils += t.amountFils; s.debtCount++ }
    else { s.paidFils += t.amountFils; s.paidCount++ }
  }
  s.netFils = s.debtFils - s.paidFils
  return s
}
