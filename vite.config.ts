import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/** Writes sw.js after the build, listing every built file so the app opens without internet. */
function offline(): Plugin {
  let outDir = 'dist'
  const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]))
  return {
    name: 'offline',
    apply: 'build',
    configResolved(c) { outDir = c.build.outDir },
    async writeBundle() {
      const { writeFileSync } = await import('node:fs')
      const files = walk(outDir).filter((f) => !/sw\.js$|\.map$|OFL\.txt$|404\.html$|(^|\/)\.[^/]+$/.test(f)).sort()
      const hash = createHash('sha256')
      for (const f of files) hash.update(f).update(readFileSync(f))
      const template = readFileSync('src/sw.template.js', 'utf8')
      hash.update(template)
      writeFileSync(join(outDir, 'sw.js'), template
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace('__FILES__', JSON.stringify(files.map((f) => relative(outDir, f).replaceAll('\\', '/')))))
    },
  }
}

export default defineConfig({
  // Relative URLs plus hash routing work at any address: user.github.io/any-repo-name/,
  // a sub-folder, or a custom domain. BASE_PATH can still force an absolute base.
  base: process.env.BASE_PATH || './',
  plugins: [react(), tailwindcss(), offline()],
  build: { target: ['es2022', 'safari16'], assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node' },
} as Parameters<typeof defineConfig>[0])
