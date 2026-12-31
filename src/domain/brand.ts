/** For code that can't read the CSS tokens (the PDF). Keep equal to --color-navy and --color-red. */
export const BRAND = { navy: '#00236f', red: '#c62139', name: 'SOUM MARKET' } as const

export interface LogoShape { d: string; fill: string }

/** Reads the shapes of the official logo file, so the PDF prints the same vector artwork. */
export function logoShapes(svg: string): { shapes: LogoShape[]; box: { x: number; y: number; w: number; h: number } } {
  const [x, y, w, h] = /viewBox="([^"]+)"/.exec(svg)![1].split(/\s+/).map(Number)
  const [tx, ty] = /translate\(([\d.-]+) ([\d.-]+)\)/.exec(svg)!.slice(1).map(Number)
  const shapes = [...svg.matchAll(/<path d="([^"]+)" fill="(#[0-9a-fA-F]{6})"/g)].map((m) => ({ d: m[1], fill: m[2] }))
  return { shapes, box: { x: x - tx, y: y - ty, w, h } }
}
