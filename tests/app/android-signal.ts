/** Lose the signal before, during and after the first page of the Android app. */
import { setTimeout as wait } from 'node:timers/promises'
import type { AndroidDevice, Page } from '@playwright/test'
import {
  ACTIVITY,
  adb,
  APP,
  connect,
  expect,
  firstPage,
  ignoreClosedConnections,
  openApp,
  startApp,
  stopApp,
} from './android-phone'

const network = () =>
  adb('dumpsys connectivity | grep "Active default network"').trim()

const flightMode = (state: 'enable' | 'disable') =>
  adb('cmd', 'connectivity', 'airplane-mode', state)

async function signal(on: boolean): Promise<void> {
  flightMode(on ? 'disable' : 'enable')
  await expect.poll(network).toMatch(on ? /:\s*\d+$/ : /:\s*none$/)
}

async function check(page: Page, when: string, online: boolean) {
  const warning = page.getByText(
    'No signal. Tabiki saves everything on this device.',
  )
  const read = () => page.evaluate(() => navigator.onLine)
  const marks = await page.evaluate(() =>
    performance
      .getEntriesByType('mark')
      .map((entry) => entry.name)
      .filter((name) => name.startsWith('signal:')),
  )
  console.log(
    `${when}: ${network()}, ${marks.join(' ')}, ` +
      `navigator.onLine=${await read()}, No signal=${await warning.isVisible()}`,
  )
  await expect.poll(read).toBe(online)
  if (online) await expect(warning).toHaveCount(0)
  else await expect(warning).toBeVisible()
  return marks
}

/** The last start leaves the phone without a signal for the check of the saved map. */
async function signalAtStart(phone: AndroidDevice, page: Page): Promise<Page> {
  await page.evaluate(() => localStorage.setItem('test:signal', 'yes'))
  stopApp()
  await signal(false)
  const before = await check(await openApp(phone), 'Before the start', false)
  expect(before).toContain('signal:warning')

  stopApp()
  await signal(true)
  page = await openApp(phone)
  const start = await check(page, 'Connected start', true)
  expect(start).toContain('signal:true')
  expect(start).not.toContain('signal:warning')
  await signal(false)
  await check(page, 'After the first page', false)

  for (const online of [true, false]) {
    adb('input', 'keyevent', 'KEYCODE_HOME')
    await expect
      .poll(() => adb('dumpsys', 'activity', 'activities'))
      .not.toMatch(new RegExp(`ResumedActivity.*${APP}/`))
    await signal(online)
    adb('am', 'start', '-W', '-n', ACTIVITY)
    await check(page, 'Back in the app', online)
  }

  // A slow phone can start its web view later than a fast one.
  for (const delay of [1000, 0, 250, 500, 750, 100, 200, 300, 400, 600, 800]) {
    stopApp()
    await signal(true)
    const start = Date.now()
    startApp()
    await wait(delay)
    await signal(false)
    const gone = Date.now() - start
    page = await firstPage(phone)
    await check(page, `Switch at ${delay} ms, no network by ${gone} ms`, false)
  }

  // Android can need a second to drop its last network, as in run 52336095798.
  stopApp()
  await signal(true)
  flightMode('enable')
  page = await openApp(phone)
  await expect.poll(network).toContain('none')
  await check(page, 'Start as Android switches to flight mode', false)
  await page.evaluate(() => localStorage.removeItem('test:signal'))
  return page
}

ignoreClosedConnections()
const phone = await connect()
try {
  await signalAtStart(phone, await openApp(phone))
  await phone.screenshot({ path: 'app-check/signal.png' })
} catch (error) {
  await phone
    .screenshot({ path: 'app-check/signal-fault.png' })
    .catch(() => undefined)
  throw error
} finally {
  await phone.close()
}
