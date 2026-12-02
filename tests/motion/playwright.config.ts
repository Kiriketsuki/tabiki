import { fileURLToPath } from 'node:url'
import { defineConfig } from '@playwright/test'
const directory =
  process.env.MOTION_PHASE === 'before' ? '.motion-baseline' : 'dist'
export default defineConfig({
  testDir: '.',
  workers: 1,
  timeout: 60000,
  use: {
    baseURL: 'http://127.0.0.1:5198',
    launchOptions: { executablePath: process.env.MOTION_BROWSER },
    serviceWorkers: 'block',
  },
  webServer: {
    cwd: fileURLToPath(new URL('../../', import.meta.url)),
    command:
      'node node_modules/vite/bin/vite.js preview --outDir ' +
      directory +
      ' --host 127.0.0.1 --port 5198 --strictPort',
    url: 'http://127.0.0.1:5198',
  },
})
