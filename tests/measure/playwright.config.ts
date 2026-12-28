import { defineConfig } from '@playwright/test'
import base from '../../playwright.config'

export default defineConfig({
  testMatch: ['steps.spec.ts', 'offline.spec.ts'],
  repeatEach: 3,
  timeout: 150_000,
  expect: { timeout: 20_000 },
  retries: 1,
  workers: 1,
  projects: base.projects?.map(({ name, use }) => ({
    name,
    use: { ...use, viewport: { width: 390, height: 664 }, hasTouch: true },
  })),
})
