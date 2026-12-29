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

export async function openApp(phone: AndroidDevice, id = APP): Promise<Page> {
  adb('am', 'start', '-W', '-n', activity(id))
  return firstPage(phone, id)
}

/** Waits for a normal start, even when the test already started the app. */
export async function firstPage(phone: AndroidDevice, id = APP): Promise<Page> {
  const page = await currentPage(phone, id)
  await expect(page.getByRole('link', { name: 'Trips' })).toBeVisible({
    timeout: START_LIMIT,
  })
  return page
}

/**
 * A tap on a link can start the app on the cover. Playwright can still list the
 * old page for some seconds, so only the number of the process is safe.
 */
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

export const defaultNetwork = () =>
  adb('dumpsys connectivity | grep "Active default network"').trim()

/** Android can keep a network for another second after the switch. */
export async function startFlightMode(): Promise<void> {
  flightMode('enable')
  await expect.poll(defaultNetwork).toContain('none')
}
