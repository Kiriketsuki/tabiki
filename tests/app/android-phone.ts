/** The virtual Android phone of the tests, with the test app on it. */
import { execFileSync } from 'node:child_process'
import {
  _android as android,
  expect as baseExpect,
  type AndroidDevice,
  type AndroidWebView,
  type Page,
} from '@playwright/test'
import config from '../../capacitor.config'

export const APP = config.appId ?? ''
/** The first start makes all tables, and a phone at GitHub can need a minute for it. */
export const START_LIMIT = 150_000
/** Each look at a page gets this time too, because the phone draws slowly. */
export const expect = baseExpect.configure({ timeout: START_LIMIT })
const activity = (id: string) => `${id}/app.tabiki.shell.MainActivity`
export const ACTIVITY = activity(APP)

/** Runs one command on the phone and gives its answer. */
export const adb = (...args: readonly string[]): string =>
  execFileSync('adb', ['shell', ...args], {
    encoding: 'utf8',
    timeout: 90_000,
    stdio: 'pipe',
  })

const CLOSED = ['EPIPE', 'ECONNRESET']

/**
 * A kill closes the connection of Playwright too. Playwright can write to it once more,
 * and nobody else can hear that error. Each other error still ends the test.
 */
export function ignoreClosedConnections(): void {
  process.on('uncaughtException', (error: NodeJS.ErrnoException) => {
    if (CLOSED.includes(error.code ?? '')) return
    console.error(error)
    process.exit(1)
  })
}

export async function connect(): Promise<AndroidDevice> {
  const [phone] = await android.devices()
  if (!phone) throw new Error('No Android phone is connected.')
  return phone
}

/** Without a wait, so that a test can end the app at once. */
export const startApp = () => adb('am', 'start', '-n', ACTIVITY)

/**
 * Opens the app and waits for its first page. Playwright lists the pages of all apps,
 * and for some seconds also the old one, so only the number of the process is safe.
 */
export async function openApp(phone: AndroidDevice, id = APP): Promise<Page> {
  adb('am', 'start', '-W', '-n', activity(id))
  const page = await currentPage(phone, id)
  await expect(page.getByRole('link', { name: 'Trips' })).toBeVisible({
    timeout: START_LIMIT,
  })
  return page
}

/** Also works when a tap on a link started the app on the cover. */
export async function currentPage(
  phone: AndroidDevice,
  id = APP,
): Promise<Page> {
  // Android can still show the old page while the new process starts.
  let last = 0
  let view: AndroidWebView | undefined
  await expect
    .poll(() => {
      const app = Number(adb(`pidof ${id} || true`))
      if (!(app > 0)) return false
      if (last && last !== app)
        console.warn(`Android changed the app process from ${last} to ${app}.`)
      last = app
      view = phone.webViews().find((candidate) => candidate.pid() === app)
      return !!view
    })
    .toBe(true)
  const page = await view!.page()
  page.setDefaultTimeout(START_LIMIT)
  return page
}

export const stopApp = (id = APP) => adb('am', 'force-stop', id)

export const flightMode = (state: 'enable' | 'disable') =>
  adb('cmd', 'connectivity', 'airplane-mode', state)

/**
 * Waits until Android has no network any more. If the signal goes in the second in which
 * the web view starts, the web view can miss it and tell the page that all is well.
 */
export async function startFlightMode(): Promise<void> {
  flightMode('enable')
  const network = () =>
    adb('dumpsys connectivity | grep "Active default network"')
  await expect.poll(network).toContain('none')
}
