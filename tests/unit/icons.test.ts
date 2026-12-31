import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const pngSize = (f: string) => { const b = readFileSync(f); expect(b.subarray(1, 4).toString()).toBe('PNG'); return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}` }
const shapes = (f: string) => [...readFileSync(f, 'utf8').matchAll(/<path [^>]+>/g)].map((m) => m[0])
const html = readFileSync('index.html', 'utf8')
const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8')) as { icons: { src: string; sizes: string; purpose: string }[] }

it('links every home screen icon and favicon, each with its real size', () => {
  const links = [...html.matchAll(/<link rel="(icon|apple-touch-icon)"[^>]*sizes="([^"]+)" href="\.\/([^"]+)"/g)].map(([, rel, sizes, href]) => ({ rel, sizes, href }))
  expect(links.filter((l) => l.rel === 'apple-touch-icon').map((l) => l.sizes)).toEqual(['152x152', '167x167', '180x180'])
  expect(links.filter((l) => l.rel === 'icon').map((l) => l.sizes)).toEqual(['16x16', '32x32', 'any'])
  for (const l of links) if (l.sizes !== 'any') expect(pngSize(`public/${l.href}`), l.href).toBe(l.sizes)
})

it('has correct manifest icons, including a maskable one', () => {
  expect(manifest.icons.map((i) => `${i.sizes} ${i.purpose}`)).toEqual(['192x192 any', '512x512 any', '512x512 maskable'])
  for (const i of manifest.icons) expect(pngSize(`public/${i.src}`), i.src).toBe(i.sizes)
})

it('keeps the official artwork, and no leftover icon files', () => {
  const original = shapes('docs/brand/soum-market-icon-original.svg')
  expect(original).toHaveLength(12)
  expect(shapes('public/icons/soum-favicon.svg')).toEqual(original)
  for (const f of readdirSync('public/icons')) expect(html.includes(f) || manifest.icons.some((i) => i.src.endsWith(f)), f).toBe(true)
  expect(existsSync('public/icons/180.png')).toBe(false)
})
