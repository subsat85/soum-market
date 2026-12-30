/** Arabic-aware text normalisation used for search and duplicate detection. */

export function toLatinDigits(s: string): string {
  return s
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
}

export function cleanName(s: string): string {
  return s.normalize('NFC').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim()
}

export function searchKey(s: string): string {
  return toLatinDigits(cleanName(s))
    .toLowerCase()
    .replace(/[\u064b-\u065f\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
}

/** Digits only, with Jordan's international prefix folded to the local form. */
export function phoneKey(s: string | null | undefined): string {
  let d = toLatinDigits(s ?? '').replace(/\D/g, '')
  if (d.startsWith('00')) d = d.slice(2)
  if (d.startsWith('962') && d.length >= 11) d = '0' + d.slice(3).replace(/^0/, '')
  return d
}

/** International digits for wa.me links, or null when the number can't be used. */
export function whatsappNumber(phone: string | null): string | null {
  const raw = toLatinDigits(phone ?? '').trim()
  if (!raw) return null
  const d = raw.replace(/\D/g, '')
  const local = phoneKey(raw)
  if (/^07\d{8}$/.test(local)) return '962' + local.slice(1)
  if (raw.startsWith('+') && d.length >= 8) return d
  if (d.startsWith('00') && d.length >= 10) return d.slice(2)
  return null
}

export interface Searchable { nameKey: string; phoneKey: string }

/** 0 = no match; higher is a better match. */
export function matchScore(c: Searchable, query: string): number {
  const q = searchKey(query)
  if (!q) return 1
  if (c.nameKey === q) return 100
  if (c.nameKey.startsWith(q)) return 80
  const words = c.nameKey.split(' ')
  const tokens = q.split(' ')
  if (tokens.every((t) => words.some((w) => w.startsWith(t)))) return 60
  if (tokens.every((t) => c.nameKey.includes(t))) return 40
  if (/^[\d\s+()-]+$/.test(q)) {
    const p = phoneKey(q)
    const plain = q.replace(/\D/g, '')
    // A partly typed international number: 96279… or 0096279…
    const intl = /^(?:00)?962(\d+)$/.exec(plain)
    if (intl && c.phoneKey.startsWith('0' + intl[1])) return 50
    if ((p && c.phoneKey.includes(p)) || (plain && c.phoneKey.includes(plain))) return c.phoneKey.startsWith(p) ? 50 : 30
  }
  return 0
}
