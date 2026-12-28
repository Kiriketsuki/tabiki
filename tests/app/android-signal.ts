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

// The Play phone lost Wi-Fi first and mobile data half a second later.
const networks = () =>
  adb(
    'logcat -d -s GnssNetworkConnectivityHandler:I | grep availableNetworkCount: | tail -1',
  )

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
async function signalAtStart(phone: AndroidDevice): Promise<Page> {
  stopApp()
  await signal(false)
  const before = await check(await openApp(phone), 'Before the start', false)
  expect(before).toContain('signal:warning')

  stopApp()
  await signal(true)
  let page = await openApp(phone)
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

  // Wait for both networks. Mobile data alone comes back much sooner.
  // Look more closely between the start of the web view and its first page.
  const times = [1000, ...Array.from({ length: 60 }, (_, i) => 150 + 10 * i)]
  for (const delay of times) {
    stopApp()
    await signal(true)
    await expect.poll(networks).toContain('availableNetworkCount: 2')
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
  await expect.poll(networks).toContain('availableNetworkCount: 2')
  flightMode('enable')
  page = await openApp(phone)
  await expect.poll(network).toContain('none')
  await check(page, 'Start as Android switches to flight mode', false)
  return page
}

ignoreClosedConnections()
const phone = await connect()
try {
  await signalAtStart(phone)
  await phone.screenshot({ path: 'app-check/signal.png' })
} catch (error) {
  await phone
    .screenshot({ path: 'app-check/signal-fault.png' })
    .catch(() => undefined)
  throw error
} finally {
  await phone.close()
}
