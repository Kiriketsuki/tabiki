/**
 * Ends the part of the app that draws the page, as Android does when it needs the
 * memory. The page must come back where the person was:
 * npx tsx tests/app/android-lost-page.ts
 */
import { mkdirSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import type { Page } from '@playwright/test'
import { zipSample } from '../helpers/real-database'
import {
  adb,
  APP,
  connect,
  expect,
  ignoreClosedConnections,
  openApp,
  startApp,
  stopApp,
} from './android-phone'
import { answerOf, atOnce, becomeRoot, hasHalfSave } from './android-root'
import { bundlePage } from './database/bundle'
import { testDatabase } from './database/kill-test'

const OUT = 'app-check'
const STOPS = 40
const LOST = 'Words that you did not save are gone.'
const TRIP = '/trips/portugal-sample'
/** WorkLine.java refuses a call with these words when the screen of its page is gone. */
const REFUSAL = 'This page is gone, so its work stops.'
/** The phone needs longer for them than Android needs to end a page and its screen. */
const CALLS = 4000
/** The app counts the lost pages of the last minute. */
const OVER_A_MINUTE = 65_000
/**
 * The page draws in a process of its own, and each new one has another number at the end
 * of its name. The command `ps` shows only the name of `grep`, so it never finds itself.
 */
const PAGE_PROCESS =
  "ps -A -o PID,NAME | grep webview:sandboxed_process | sed 's/^ *//;s/ .*//'"
const END_PAGE = `kill -9 $(${PAGE_PROCESS})`

mkdirSync(OUT, { recursive: true })
ignoreClosedConnections()
await becomeRoot()
let phone = await connect()

const appProcess = () => answerOf('pidof', APP)
const pathOf = (page: Page) => new URL(page.url()).pathname

/** The old connection still shows the lost page, so this makes a new one. */
async function pageAgain(): Promise<Page> {
  await phone.close().catch(() => undefined)
  phone = await connect()
  return openApp(phone)
}

/**
 * Leaves many calls in the phone, so that some come to a plugin after its screen is gone.
 * The question about the backup takes long, and the question to the database waits for it.
 */
async function leaveCalls(page: Page): Promise<void> {
  await page.evaluate((calls) => {
    type Ask = (plugin: string, name: string, data?: object) => Promise<unknown>
    const { Capacitor: phone } = window as unknown as {
      Capacitor: { nativePromise: Ask }
    }
    const ignore = () => undefined
    for (let call = 0; call < calls; call++) {
      phone.nativePromise('PhoneBackup', 'state').catch(ignore)
      if (call % 10 > 0) continue
      phone
        .nativePromise('TripDatabase', 'run', { sql: 'SELECT 1' })
        .catch(ignore)
      phone.nativePromise('TripFiles', 'list').catch(ignore)
    }
  }, CALLS)
}

const countRefusals = () =>
  Number(answerOf(`logcat -d | grep -cF '${REFUSAL}' || true`))

async function losePage(): Promise<Page> {
  const before = appProcess()
  adb(END_PAGE)
  const page = await pageAgain()
  expect(appProcess()).toBe(before)
  return page
}

async function countStops(page: Page): Promise<void> {
  await page.goto(new URL(TRIP, page.url()).href)
  await page.getByRole('button', { name: 'Open all days' }).click()
  await expect(page.locator('[data-item-id]')).toHaveCount(STOPS)
}

try {
  adb('pm', 'clear', APP)
  let page = await openApp(phone)
  await page.getByRole('button', { name: 'New trip or import' }).click()
  await page.getByRole('button', { name: 'Import a trip' }).click()
  await page.waitForURL(/\/import/)
  await page.locator('input[type=file]').setInputFiles({
    name: 'portugal-sample.zip',
    mimeType: 'application/zip',
    buffer: zipSample((_name, text) => text),
  })
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await page.waitForURL(/\/trips\/portugal-sample/)

  await page.goto(new URL(`${TRIP}/today`, page.url()).href)
  // The tab "Today" stands there only on a day of the trip.
  const today = () => page.getByRole('heading', { name: /^Portugal Sample, / })
  await expect(today()).toBeVisible()
  await leaveCalls(page)
  page = await losePage()
  // Without a late call, this loss says nothing about the closed line.
  const late = countRefusals()
  expect(late).toBeGreaterThan(0)
  console.log(`OK  The app lives on after ${late} late calls of the lost page`)
  expect(pathOf(page)).toBe(`${TRIP}/today`)
  await expect(today()).toBeVisible()
  await expect(page.getByText(LOST)).toHaveCount(0)
  await phone.screenshot({ path: `${OUT}/9-today-is-back.png` })
  console.log('OK  Today comes back when Android ends the page')

  await page.waitForTimeout(OVER_A_MINUTE)
  adb('input', 'keyevent', 'KEYCODE_HOME')
  await expect
    .poll(() => adb('dumpsys', 'activity', 'activities'))
    .not.toMatch(new RegExp(`ResumedActivity.*${APP}/`))
  await wait(3000)
  page = await losePage()
  expect(pathOf(page)).toBe(`${TRIP}/today`)
  await expect(today()).toBeVisible()
  console.log('OK  Today comes back when the page ends in the background')

  await page.waitForTimeout(OVER_A_MINUTE)
  await countStops(page)
  const stop = page.locator('[data-item-id]').first()
  await stop.click()
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await page.getByPlaceholder('Name of the stop').fill('Half a thought')
  // The phone needs a moment to write the note down.
  await page.waitForTimeout(1000)
  page = await losePage()
  expect(pathOf(page)).toBe(TRIP)
  await expect(page.getByText(LOST)).toBeVisible()
  await page.waitForTimeout(5000)
  await phone.screenshot({ path: `${OUT}/10-words-are-gone.png` })
  await page.getByRole('button', { name: 'OK', exact: true }).click()
  await expect(page.getByText(LOST)).toHaveCount(0)
  await countStops(page)
  await expect(page.getByText('Half a thought')).toHaveCount(0)
  console.log(
    'OK  The app says that unsaved words are gone, and no stop changed',
  )

  page = await losePage()
  expect(pathOf(page)).toBe('/')
  console.log(
    'OK  The first page comes when the page goes two times in a minute',
  )

  const before = appProcess()
  adb(END_PAGE)
  await expect.poll(appProcess).not.toBe(before)
  page = await pageAgain()
  await countStops(page)
  console.log(
    'OK  Android ends the app after the third time, and the trip is whole',
  )

  stopApp()
  startApp()
  // The page has its process some moments before it has an address.
  adb(`while ! ${END_PAGE} 2> /dev/null; do :; done`)
  page = await pageAgain()
  await expect(
    page.locator('.field-journal').getByRole('button').first(),
  ).toBeVisible()
  console.log('OK  The app opens when Android ends the page at the start')

  const testPage = await bundlePage()
  await testDatabase(
    {
      async start(onLine) {
        const tabiki = await pageAgain()
        tabiki.on('console', (message) => onLine(message.text()))
        // The page saves without an end, so nobody waits for it.
        void tabiki.evaluate(testPage).catch(() => undefined)
      },
      hasHalfSave,
    },
    [
      {
        name: 'End the page in a save',
        times: 8,
        isSudden: true,
        run: (isAimed) => {
          adb(atOnce(isAimed, END_PAGE))
          return Promise.resolve()
        },
      },
    ],
  )
} catch (error) {
  await phone
    .screenshot({ path: `${OUT}/lost-page-fault.png` })
    .catch(() => undefined)
  throw error
} finally {
  await phone.close().catch(() => undefined)
}
