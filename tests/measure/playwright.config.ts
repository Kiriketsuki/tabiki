import { defineConfig } from '@playwright/test'
import base from '../../playwright.config'

export default defineConfig({
  testMatch: 'steps.spec.ts',
  timeout: 150_000,
  expect: { timeout: 20_000 },
  retries: 1,
  workers: 1,
  projects: base.projects?.map(({ name, use }) => ({
    name,
    use: { ...use, viewport: { width: 390, height: 664 }, hasTouch: true },
  })),
})
