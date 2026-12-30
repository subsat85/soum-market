/**
 * All money is a whole number of fils (1 JOD = 1000 fils).
 * Text is converted digit by digit, so no floating-point value is ever involved.
 */
import { AppError } from './errors'
import { toLatinDigits } from './text'

export const FILS_PER_JOD = 1000
export const MAX_FILS = 1_000_000 * FILS_PER_JOD

/** Normalises what a keyboard may produce: Arabic digits, "٫" or "," as decimal separator. */
export function cleanAmountText(raw: string): string {
  let s = toLatinDigits(raw).replace(/[٫,،]/g, '.').replace(/[^\d.]/g, '')
  const dot = s.indexOf('.')
  if (dot >= 0) s = s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, '').slice(0, 3)
  const [int, ...rest] = s.split('.')
  const trimmed = int.replace(/^0+(?=\d)/, '').slice(0, 7)
  return rest.length ? `${trimmed || '0'}.${rest[0]}` : trimmed
}

/** Strict parse. Returns null for anything that isn't a plain amount with up to 3 decimals. */
export function parseFils(raw: string): number | null {
  const s = toLatinDigits(raw.trim()).replace(/[٫,،]/g, '.')
  const m = /^(\d{1,9})(?:\.(\d{0,3}))?$/.exec(s)
  if (!m) return null
  return Number(m[1]) * FILS_PER_JOD + Number((m[2] ?? '').padEnd(3, '0'))
}

export function isValidAmount(n: unknown): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n > 0 && n <= MAX_FILS
}

export function assertAmount(n: unknown): asserts n is number {
  if (!Number.isSafeInteger(n) || (n as number) <= 0) throw new AppError('أدخل مبلغًا أكبر من صفر.')
  if ((n as number) > MAX_FILS) throw new AppError(`المبلغ أكبر من الحد المسموح (${formatFils(MAX_FILS)} د.أ).`)
}

export function splitFils(fils: number): { sign: '' | '-'; int: string; dec: string } {
  const abs = Math.abs(fils)
  const dec = abs % FILS_PER_JOD
  const int = (abs - dec) / FILS_PER_JOD
  return {
    sign: fils < 0 ? '-' : '',
    int: String(int).replace(/\B(?=(\d{3})+(?!\d))/g, ','),
    dec: String(dec).padStart(3, '0'),
  }
}

/** "1,234.500" */
export function formatFils(fils: number): string {
  const p = splitFils(fils)
  return `${p.sign}${p.int}.${p.dec}`
}

/** Text for an editable field: "12.5", "10", "0.75" */
export function filsToInput(fils: number): string {
  const p = splitFils(fils)
  const dec = p.dec.replace(/0+$/, '')
  return p.int.replace(/,/g, '') + (dec ? '.' + dec : '')
}

export function sumFils(values: Iterable<number>): number {
  let t = 0
  for (const v of values) t += v
  return t
}
