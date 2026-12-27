/**
 * Tests the database of the trips on a virtual Android phone. Walk through the app
 * first, because the trip of the walk must also stay whole:
 * npx tsx tests/app/android.ts && npx tsx tests/app/android-database.ts
 */
import { execFileSync } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import { expect } from '@playwright/test'
import { adb, APP, connect, openApp, startApp, stopApp } from './android-phone'
import { bundlePage } from './database/bundle'
import { testDatabase } from './database/kill-test'

const DATABASE = `/data/data/${APP}/databases/tabiki.db`
const HALF_SAVE = `${DATABASE}-journal`
const BOOT_ID = '/proc/sys/kernel/random/boot_id'
const RESTART_LIMIT = 180_000
const STOPS = 40
const FIRST_STARTS = 8
/** The app makes its database within this time after a tap on its icon. */
const FIRST_START_MS = 2500

/** Only the root user of a virtual phone can look into the app and cut the power. */
function becomeRoot(): void {
  execFileSync('adb', ['root'], { timeout: 30_000 })
  execFileSync('adb', ['wait-for-device'], { timeout: 60_000 })
}

function answerOf(...args: readonly string[]): string {
  try {
    return adb(...args).trim()
  } catch {
    return ''
  }
}

becomeRoot()
const page = await bundlePage()
let phone = await connect()

function killApp(): Promise<void> {
  stopApp()
  return Promise.resolve()
}

/** The phone starts again at once. It writes nothing that waits in its memory. */
async function cutThePower(): Promise<void> {
  const old = adb('cat', BOOT_ID).trim()
  answerOf('echo b > /proc/sysrq-trigger')
  await phone.close().catch(() => undefined)
  const end = Date.now() + RESTART_LIMIT
  const isReady = () =>
    ![old, ''].includes(answerOf('cat', BOOT_ID)) &&
    answerOf('getprop', 'sys.boot_completed') === '1'
  while (!isReady()) {
    if (Date.now() > end) throw new Error('The phone did not start again.')
    await wait(1000)
  }
  becomeRoot()
  phone = await connect()
}

/** A new app makes its tables at the first start, and a kill can hit each step. */
async function killFirstStarts(): Promise<void> {
  stopApp()
  let half = 0
  for (let index = 0; index < FIRST_STARTS; index++) {
    adb('pm', 'clear', APP)
    startApp()
    await wait(Math.random() * FIRST_START_MS)
    stopApp()
    if (answerOf('stat', '-c', '%s', DATABASE)) half++
    const tabiki = await openApp(phone)
    await expect(
      tabiki.getByRole('button', { name: 'New trip or import' }),
    ).toBeEnabled()
    await expect(tabiki.getByText('Your trips did not open')).toHaveCount(0)
    stopApp()
  }
  console.log(
    `OK  Kill the first start: ${FIRST_STARTS} times, ` +
      `${half} of them with a new database, each next start works`,
  )
}

try {
  await testDatabase(
    {
      async start(onLine) {
        const tabiki = await openApp(phone)
        tabiki.on('console', (message) => onLine(message.text()))
        // The page saves without an end, so nobody waits for it.
        void tabiki.evaluate(page).catch(() => undefined)
      },
      hasHalfSave: () => Number(answerOf('stat', '-c', '%s', HALF_SAVE)) > 0,
    },
    [
      { name: 'Kill the app', times: 20, run: killApp },
      { name: 'Cut the power of the phone', times: 4, run: cutThePower },
    ],
  )
  stopApp()
  const tabiki = await openApp(phone)
  await tabiki
    .locator('.field-journal')
    .getByRole('button', { name: 'Portugal Sample' })
    .click()
  await tabiki.getByRole('button', { name: 'Open all days' }).click()
  await expect(tabiki.locator('[data-item-id]')).toHaveCount(STOPS)
  console.log(`OK  The trip of the walk still has its ${STOPS} stops`)
  await killFirstStarts()
} catch (error) {
  await phone
    .screenshot({ path: 'app-check/database-fault.png' })
    .catch(() => undefined)
  throw error
} finally {
  await phone.close()
}
