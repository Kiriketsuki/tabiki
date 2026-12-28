/** Lose the signal before, during and after the first page of the Android app. */
import { setTimeout as wait } from 'node:timers/promises'
import type { AndroidDevice, Page } from '@playwright/test'
import {
  ACTIVITY,
  adb,
  APP,
  defaultNetwork,
  expect,
  firstPage,
  flightMode,
  openApp,
  startApp,
  startFlightMode,
  stopApp,
} from './android-phone'

const checkMarks = process.env.SIGNAL_MARKS === 'yes'
const warningOn = (page: Page) =>
  page.getByText('No signal. Tabiki saves everything on this device.')
const connected = /:\s*\d+$/

async function restoreSignal(): Promise<void> {
  flightMode('disable')
  await expect.poll(defaultNetwork).toMatch(connected)
}

// Mobile data alone comes back much sooner. Wait for Wi-Fi too.
const networkCount = () =>
  adb(
    'logcat -d -s GnssNetworkConnectivityHandler:I | grep availableNetworkCount: | tail -1',
  )

async function check(page: Page, when: string, online: boolean) {
  const warning = warningOn(page)
  const read = () => page.evaluate(() => navigator.onLine)
  const first = await read()
  if (first !== online)
    console.log(`${when}: first read navigator.onLine=${first}`)
  await expect.poll(read).toBe(online)
  if (online) await expect(warning).toHaveCount(0)
  else await expect(warning).toBeVisible()
  console.log(
    `${when}: ${defaultNetwork()}, ` +
      `navigator.onLine=${await read()}, No signal=${await warning.isVisible()}`,
  )
  return page.evaluate(() =>
    performance
      .getEntriesByType('mark')
      .map((entry) => entry.name)
      .filter((name) => name.startsWith('signal:')),
  )
}

// On an open page the warning must come within five seconds of losing the network.
async function loseSignal(page: Page, when: string): Promise<void> {
  const start = Date.now()
  await startFlightMode()
  const gone = Date.now()
  await warningOn(page).waitFor({ state: 'visible', timeout: 5000 })
  const shown = Date.now()
  console.log(
    `${when}: warning ${shown - gone} ms after Android had no network, ` +
      `${shown - start} ms after the request for flight mode`,
  )
  await check(page, when, false)
}

// A switch between two networks must not leave a warning on a connected phone.
async function switchNetworks(phone: AndroidDevice): Promise<void> {
  stopApp()
  await restoreSignal()
  await expect.poll(networkCount).toContain('availableNetworkCount: 2')
  const page = await openApp(phone)
  await check(page, 'Wi-Fi and mobile data', true)
  const wifi = defaultNetwork()
  const start = Date.now()
  adb('cmd', 'wifi', 'set-wifi-enabled', 'disabled')
  const nextNetwork = () => {
    const current = defaultNetwork()
    return current === wifi ? '' : current
  }
  await expect.poll(nextNetwork, { intervals: [100] }).toMatch(connected)
  console.log(`Android switched to mobile data within ${Date.now() - start} ms`)
  await expect.poll(networkCount).toContain('availableNetworkCount: 1')
  await check(page, 'Mobile data alone', true)
  adb('cmd', 'wifi', 'set-wifi-enabled', 'enabled')
  await expect.poll(networkCount).toContain('availableNetworkCount: 2')
  const marks = await check(page, 'Wi-Fi again', true)
  if (checkMarks) expect(marks).not.toContain('signal:warning')
  await loseSignal(page, 'Loss of both networks after the switch')
}

/** Leave the last page open for the check of the saved streets, without a reload. */
export async function signalAtStart(phone: AndroidDevice): Promise<Page> {
  stopApp()
  await startFlightMode()
  const before = await check(await openApp(phone), 'Before the start', false)
  if (checkMarks) {
    expect(before[0]).toBe('signal:false')
    expect(before).toContain('signal:warning')
  } else {
    expect(before).toEqual([])
    console.log('This build has no watch at boot. Check the page alone.')
  }

  stopApp()
  await restoreSignal()
  let page = await openApp(phone)
  const start = await check(page, 'Connected start', true)
  if (checkMarks) {
    expect(start).toContain('signal:true')
    expect(start).not.toContain('signal:false')
    expect(start).not.toContain('signal:warning')
    console.log('OK  The watch saw no warning during the connected start')
  }
  await loseSignal(page, 'After the first page')

  for (const online of [true, false]) {
    adb('input', 'keyevent', 'KEYCODE_HOME')
    await expect
      .poll(() => adb('dumpsys', 'activity', 'activities'))
      .not.toMatch(new RegExp(`ResumedActivity.*${APP}/`))
    if (online) await restoreSignal()
    else await startFlightMode()
    adb('am', 'start', '-W', '-n', ACTIVITY)
    await check(page, 'Back in the app', online)
  }

  await switchNetworks(phone)

  // The phone in run 52363227916 lost its last network 1.172 s after launch
  // when we asked for flight mode after 470 ms. Mobile data alone goes sooner.
  for (const delay of [1000, 470]) {
    stopApp()
    await restoreSignal()
    await expect.poll(networkCount).toContain('availableNetworkCount: 2')
    const start = Date.now()
    startApp()
    await wait(delay)
    await startFlightMode()
    const gone = Date.now() - start
    page = await firstPage(phone)
    await check(page, `Switch at ${delay} ms, no network by ${gone} ms`, false)
  }

  return page
}
