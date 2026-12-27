import { defineConfig } from '@playwright/test'

const url = 'http://127.0.0.1:4785'
export default defineConfig({
  testDir: '.',
  testMatch: 'bench.spec.ts',
  retries: 0,
  timeout: 235000,
  globalTimeout: 265000,
  expect: { timeout: 45000 },
  reporter: 'line',
  outputDir: '../../test-results/startup',
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
  ],
  use: {
    baseURL: url,
    serviceWorkers: 'block',
    timezoneId: 'Europe/Lisbon',
    locale: 'en-GB',
    hasTouch: true,
    viewport: { width: 390, height: 844 },
    actionTimeout: 50000,
    navigationTimeout: 60000,
  },
  webServer: {
    command:
      'node node_modules/vite/bin/vite.js preview --outDir .playwright-mcp/startup --host 127.0.0.1 --port 4785 --strictPort',
    cwd: process.cwd(),
    url,
    timeout: 36000,
    reuseExistingServer: false,
  },
})
