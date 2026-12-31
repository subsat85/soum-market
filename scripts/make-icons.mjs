// Renders every application icon from the official SVG: npm run icons
// The artwork is never edited. Only the frame (viewBox) and the white background change.
import { readFileSync, writeFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const SOURCE = 'docs/brand/soum-market-icon-original.svg'
const CENTRE = 2048 // the ring is centred in the 4096 x 4096 drawing
const RING = 2970 // outer diameter of the ring

const source = readFileSync(SOURCE, 'utf8')
/** `fill`: how much of the icon's width the ring takes. */
function framed(fill, radius = 0) {
  const side = Math.round(RING / fill)
  const start = CENTRE - side / 2
  const out = source
    .replace(/width="4096\.00" height="4096\.00" viewBox="0 0 4096\.0 4096\.0"/, `width="512" height="512" viewBox="${start} ${start} ${side} ${side}"`)
    .replace('<g id="document"', `<rect x="${start}" y="${start}" width="${side}" height="${side}" rx="${side * radius}" fill="#ffffff"/><g id="document"`)
  if (out === source) throw new Error('Unexpected SVG header')
  return out
}

const ICONS = [
  // Home screen icons are square: iOS and iPadOS round the corners themselves.
  ...[152, 167, 180].map((size) => ({ file: `soum-apple-${size}.png`, size, svg: framed(0.84) })),
  ...[192, 512].map((size) => ({ file: `soum-${size}.png`, size, svg: framed(0.84) })),
  // Everything that matters stays inside the central 80% that every mask keeps.
  { file: 'soum-maskable-512.png', size: 512, svg: framed(0.77) },
  ...[16, 32].map((size) => ({ file: `soum-favicon-${size}.png`, size, svg: framed(0.97, 0.2), transparent: true })),
]

const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL })
const page = await browser.newPage()
for (const { file, size, svg, transparent } of ICONS) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<style>html,body{margin:0;background:transparent}img{display:block;width:${size}px;height:${size}px}</style><img src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}">`)
  await page.locator('img').evaluate((i) => i.decode())
  await page.screenshot({ path: `public/icons/${file}`, omitBackground: !!transparent })
}
await browser.close()
writeFileSync('public/icons/soum-favicon.svg', framed(0.97, 0.2))
