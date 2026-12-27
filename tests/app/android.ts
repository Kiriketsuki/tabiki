/**
 * Walks through the test app on a virtual Android phone.
 * Install the app first, then run: npx tsx tests/app/android.ts
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { _android as android, expect, type Page } from '@playwright/test'
import config from '../../capacitor.config'
import { zipSample } from '../helpers/real-database'

const APP = config.appId ?? ''
const ACTIVITY = `${APP}/app.tabiki.shell.MainActivity`
const OUT = 'app-check'
const START_LIMIT = 60_000
const STOPS = 40

const adb = (...args: readonly string[]) =>
  execFileSync('adb', ['shell', ...args], { timeout: 30_000 })

mkdirSync(OUT, { recursive: true })
// A slow virtual phone shows a warning about its own start screen on each picture.
adb('settings', 'put', 'global', 'hide_error_dialogs', '1')
adb('am', 'broadcast', '-a', 'android.intent.action.CLOSE_SYSTEM_DIALOGS')
const [phone] = await android.devices()
if (!phone) throw new Error('No Android phone is connected.')

/**
 * Opens the app and waits for its first page. Playwright lists the pages of all apps,
 * and for some seconds also the old one, so only the number of the process is safe.
 */
async function openApp(): Promise<Page> {
  adb('am', 'start', '-W', '-n', ACTIVITY)
  const app = Number(adb('pidof', APP).toString())
  const find = () => phone.webViews().find((view) => view.pid() === app)
  await expect.poll(() => find()?.pid(), { timeout: START_LIMIT }).toBe(app)
  const page = await find()!.page()
  page.setDefaultTimeout(START_LIMIT)
  await expect(page.getByRole('link', { name: 'Trips' })).toBeVisible({
    timeout: START_LIMIT,
  })
  return page
}

const stopApp = () => adb('am', 'force-stop', APP)

const picture = (name: string) =>
  phone.screenshot({ path: `${OUT}/${name}.png` })

/** Opens every day and counts the stops, so that no part can be missing. */
async function countStops(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Open all days' }).click()
  await expect(page.locator('[data-item-id]')).toHaveCount(STOPS, {
    timeout: START_LIMIT,
  })
}

async function step(name: string, run: () => Promise<void>): Promise<void> {
  const start = Date.now()
  await run()
  console.log(`OK  ${name}, ${((Date.now() - start) / 1000).toFixed(1)} s`)
}

try {
  let page = await openApp()
  await step('Open the app', () => picture('1-start').then(() => undefined))

  await step('Import the made-up trip', async () => {
    await page.getByRole('button', { name: 'New trip or import' }).click()
    await page.getByRole('button', { name: 'Import a trip' }).click()
    await page.locator('input[type=file]').setInputFiles({
      name: 'portugal-sample.zip',
      mimeType: 'application/zip',
      buffer: zipSample((_name, text) => text),
    })
    await page.getByRole('button', { name: 'Import', exact: true }).click()
    await page.waitForURL(/\/trips\/portugal-sample/)
    await countStops(page)
    await picture('2-trip')
  })

  await step('Refuse an address that the app does not know', async () => {
    const blocked = await page.evaluate(
      () =>
        new Promise<string>((resolve) => {
          document.addEventListener(
            'securitypolicyviolation',
            ({ blockedURI }) => resolve(blockedURI),
            { once: true },
          )
          fetch('https://example.com/').then(
            () => resolve('nothing'),
            () => setTimeout(() => resolve('no rule'), 1000),
          )
        }),
    )
    expect(blocked).toContain('https://example.com')
  })

  await step('Start again in flight mode', async () => {
    stopApp()
    adb('cmd', 'connectivity', 'airplane-mode', 'enable')
    page = await openApp()
    await picture('3-flight-mode')
    // The map has a pin with the same name.
    await page
      .locator('.field-journal')
      .getByRole('button', { name: 'Portugal Sample' })
      .click()
    await countStops(page)
    await picture('4-trip-in-flight-mode')
  })
} catch (error) {
  await picture('fault').catch(() => undefined)
  throw error
} finally {
  await phone.close()
}
