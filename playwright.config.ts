import { defineConfig, devices } from '@playwright/test'

/** Import, edit, a save that stops, a load without a signal, Today and backup. */
const FIREFOX_WALK = [
  'import-on-a-phone',
  'keep-fields',
  'close-during-save',
  'save-safety',
  'app-copy',
  'page-files',
  'save-trip-map',
  'pdf-ticket',
  'today-screen',
  'quick-changes',
  'backup-dialog',
  'keep-transfer-fields',
].map((name) => `**/${name}.spec.ts`)

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // The machine on GitHub has four processors. One stays free for the server.
  workers: process.env.CI ? 3 : undefined,
  reporter: 'html',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      // The main walk of a traveller, on a large phone with Firefox.
      name: 'firefox',
      testMatch: FIREFOX_WALK,
      timeout: 60_000,
      use: {
        browserName: 'firefox',
        viewport: { width: 565, height: 1030 },
        hasTouch: true,
        // A headless Firefox has no WebGL on GitHub, so the map needs a screen.
        headless: !process.env.CI,
        launchOptions: { firefoxUserPrefs: { 'webgl.force-enabled': true } },
      },
    },
  ],
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
