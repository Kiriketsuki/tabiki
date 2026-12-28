import { defineConfig, devices } from '@playwright/test'

/**
 * The main walk of a traveller and the saves. Firefox runs these for each pull
 * request, and the complete suite each night (FIREFOX_ALL).
 */
const FIREFOX_WALK = [
  'import-on-a-phone',
  'edit-stop-place',
  'close-during-save',
  'save-safety',
  'reload-while-loading',
  'app-copy',
  'today-screen',
  'backup-dialog',
  'address-move',
  'lost-map-picture',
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
      // A large phone with Firefox.
      name: 'firefox',
      ...(process.env.FIREFOX_ALL ? {} : { testMatch: FIREFOX_WALK }),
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
    {
      // The engine of Safari at the size of an iPhone. It runs each night and by
      // hand (webkit.yml), and never in the check of a pull request.
      name: 'webkit',
      timeout: 90_000,
      expect: { timeout: 15_000 },
      use: {
        browserName: 'webkit',
        viewport: { width: 390, height: 664 },
        hasTouch: true,
        isMobile: true,
        // The processor draws the map here. The density of an iPhone means nine
        // times as many pixels, and the page then stands still.
        deviceScaleFactor: 1,
      },
    },
  ],
  // A browser keeps the data of each port apart. The test of the move to a new address
  // uses the second one as the new address.
  webServer: [4173, 4174].map((port) => ({
    command: port === 4174 && process.env.CHECK_USUAL ? `npm --prefix screen-before run preview -- --host 127.0.0.1 --port 4174 --strictPort` : `npm run preview -- --host 127.0.0.1 --port ${port} --strictPort`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  })),
})
