/** The virtual Android phone of the tests, with the test app on it. */
import { execFileSync } from 'node:child_process'
import {
  _android as android,
  expect,
  type AndroidDevice,
  type Page,
} from '@playwright/test'
import config from '../../capacitor.config'

export const APP = config.appId ?? ''
export const START_LIMIT = 60_000
const ACTIVITY = `${APP}/app.tabiki.shell.MainActivity`

/** Runs one command on the phone and gives its answer. */
export const adb = (...args: readonly string[]): string =>
  execFileSync('adb', ['shell', ...args], { encoding: 'utf8', timeout: 30_000 })

export async function connect(): Promise<AndroidDevice> {
  const [phone] = await android.devices()
  if (!phone) throw new Error('No Android phone is connected.')
  return phone
}

/** Without a wait, so that a test can end the app at once. */
export const startApp = () => adb('am', 'start', '-n', ACTIVITY)

/** Opens the app and waits for its first page. */
export async function openApp(phone: AndroidDevice): Promise<Page> {
  adb('am', 'start', '-W', '-n', ACTIVITY)
  const view = await phone.webView({ pkg: APP }, { timeout: START_LIMIT })
  const page = await view.page()
  page.setDefaultTimeout(START_LIMIT)
  await expect(page.getByRole('link', { name: 'Trips' })).toBeVisible({
    timeout: START_LIMIT,
  })
  return page
}

/** Playwright still offers the old page for some seconds after the app stopped. */
export async function stopApp(phone: AndroidDevice): Promise<void> {
  adb('am', 'force-stop', APP)
  await expect
    .poll(() => phone.webViews().length, { timeout: START_LIMIT })
    .toBe(0)
}
