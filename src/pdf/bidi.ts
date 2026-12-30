import bidiFactory from 'bidi-js'

const bidi = bidiFactory()

export interface Run { text: string; rtl: boolean }

/**
 * Splits right-to-left text into runs in visual order (left to right on paper).
 */
export function visualRuns(text: string): Run[] {
  if (!text) return []
  const levels = bidi.getEmbeddingLevels(text, 'rtl')
  const L = levels.levels
  const mirrored = bidi.getMirroredCharactersMap(text, L)
  const runs: { start: number; end: number; level: number }[] = []
  for (let i = 0; i < text.length; i++) {
    const last = runs[runs.length - 1]
    if (last && last.level === L[i]) last.end = i + 1
    else runs.push({ start: i, end: i + 1, level: L[i] })
  }
  const max = Math.max(...L)
  for (let lvl = max; lvl >= 1; lvl--) {
    for (let i = 0; i < runs.length; i++) {
      if (runs[i].level < lvl) continue
      let j = i
      while (j + 1 < runs.length && runs[j + 1].level >= lvl) j++
      runs.splice(i, j - i + 1, ...runs.slice(i, j + 1).reverse())
      i = j
    }
  }
  return runs.map((r) => {
    const raw = text.slice(r.start, r.end)
    if (r.level % 2 === 0) return { text: raw, rtl: false }
    let s = ''
    for (let i = r.start; i < r.end; i++) s += mirrored.get(i) ?? text[i]
    // The font engine reverses runs that contain Arabic letters, but treats spaces
    // and punctuation on their own as left-to-right, so those are reversed here.
    if (!/[\u0620-\u064a\u066e-\u06d3]/.test(raw)) s = Array.from(s).reverse().join('')
    return { text: s, rtl: true }
  })
}
