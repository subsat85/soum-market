/** Everything here uses the device's local time. A day is written "YYYY-MM-DD". */
import { toLatinDigits } from './text'

export type DayKey = string

const MONTHS = ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول']
const DAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']
const p2 = (n: number) => String(n).padStart(2, '0')

export function dayKey(ms: number): DayKey {
  const d = new Date(ms)
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
}

export function isDayKey(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(toLatinDigits(s))
  if (!m) return false
  const d = new Date(+m[1], +m[2] - 1, +m[3])
  return d.getMonth() === +m[2] - 1 && d.getDate() === +m[3]
}

function parts(day: DayKey): [number, number, number] {
  const [y, m, d] = day.split('-').map(Number)
  return [y, m, d]
}

/** First millisecond of the day. */
export function dayStart(day: DayKey): number {
  const [y, m, d] = parts(day)
  return new Date(y, m - 1, d).getTime()
}

/** First millisecond of the following day (correct across daylight-saving changes). */
export function dayEnd(day: DayKey): number {
  const [y, m, d] = parts(day)
  return new Date(y, m - 1, d + 1).getTime()
}

export function addDays(day: DayKey, n: number): DayKey {
  const [y, m, d] = parts(day)
  return dayKey(new Date(y, m - 1, d + n).getTime())
}

export function monthStart(day: DayKey, offset = 0): DayKey {
  const [y, m] = parts(day)
  return dayKey(new Date(y, m - 1 + offset, 1).getTime())
}

export function monthEnd(day: DayKey, offset = 0): DayKey {
  const [y, m] = parts(day)
  return dayKey(new Date(y, m + offset, 0).getTime())
}

export function formatDayLong(day: DayKey): string {
  const [y, m, d] = parts(day)
  return `${DAYS[new Date(y, m - 1, d).getDay()]} ${d} ${MONTHS[m - 1]} ${y}`
}

export function formatDay(day: DayKey): string {
  const [y, m, d] = parts(day)
  return `${d} ${MONTHS[m - 1]} ${y}`
}

/** 31/12/2026 */
export function formatDayNumeric(day: DayKey): string {
  const [y, m, d] = parts(day)
  return `${p2(d)}/${p2(m)}/${y}`
}

export function formatTime(ms: number): string {
  const d = new Date(ms)
  const h = d.getHours()
  return `${h % 12 || 12}:${p2(d.getMinutes())} ${h < 12 ? 'ص' : 'م'}`
}

export function relativeDay(ms: number, now = Date.now()): string {
  const day = dayKey(ms)
  const today = dayKey(now)
  if (day === today) return 'اليوم'
  if (day === addDays(today, -1)) return 'أمس'
  return day.slice(0, 4) === today.slice(0, 4) ? formatDay(day).replace(/ \d{4}$/, '') : formatDay(day)
}

export function formatDateTime(ms: number): string {
  return `${formatDay(dayKey(ms))}، ${formatTime(ms)}`
}
