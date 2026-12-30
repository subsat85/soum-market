import { defineConfig, type Project } from '@playwright/test'

// WebKit is the engine behind Safari: BROWSER=webkit npm run test:e2e
const webkit = process.env.BROWSER === 'webkit'
const use = webkit ? { browserName: 'webkit' as const } : { browserName: 'chromium' as const, channel: process.env.CHROME_CHANNEL }
const size = (name: string, width: number, height: number, hasTouch = true): Project => ({ name, use: { ...use, viewport: { width, height }, hasTouch, deviceScaleFactor: 1 } })

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  workers: 2,
  reporter: 'list',
  use: { baseURL: 'http://localhost:4188/any-repo-name/', locale: 'ar-JO', timezoneId: 'Asia/Amman', acceptDownloads: true, actionTimeout: 10_000 },
  webServer: { command: 'node tests/e2e/serve.mjs', url: 'http://localhost:4188/any-repo-name/', reuseExistingServer: true },
  projects: [size('ipad-landscape', 1180, 760), size('ipad-portrait', 820, 1106), size('iphone', 393, 740), size('desktop', 1440, 900, false)],
})
