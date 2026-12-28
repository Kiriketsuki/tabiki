import { fileURLToPath } from 'node:url'
import { defineConfig } from '@playwright/test'

const PORT = 5197

/** The browser that is installed, because the one of Playwright leaves gaps in a map. */
export default defineConfig({
  testDir: '.',
  workers: 1,
  timeout: 90_000,
  reporter: 'line',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    channel: 'chrome',
    serviceWorkers: 'block',
  },
  webServer: {
    cwd: fileURLToPath(new URL('../../', import.meta.url)),
    command: `node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}`,
  },
})
