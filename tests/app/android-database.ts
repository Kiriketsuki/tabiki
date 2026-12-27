/**
 * Tests the database of the trips on a virtual Android phone. Walk through the app
 * first, because the trip of the walk must also stay whole:
 * npx tsx tests/app/android.ts && npx tsx tests/app/android-database.ts
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as wait } from 'node:timers/promises'
import { expect } from '@playwright/test'
import { migrations } from '@/shared/db/migrations'
import { sampleDevice } from '../helpers/backup-device'
import {
  adb,
  APP,
  connect,
  ignoreClosedConnections,
  openApp,
  START_LIMIT,
  startApp,
  stopApp,
} from './android-phone'
import { bundlePage } from './database/bundle'
import { testDatabase } from './database/kill-test'

const DATABASE = `/data/data/${APP}/databases/tabiki.db`
const HALF_SAVE = `${DATABASE}-journal`
const BOOT_ID = '/proc/sys/kernel/random/boot_id'
const RESTART_LIMIT = 180_000
const STOPS = 40
const FIRST_STARTS = 8
/** The app makes its tables within this time after it made the file. */
const LONGEST_FIRST_SAVE_S = 1.5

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

ignoreClosedConnections()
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

/** Reads a copy of the database, because the app must not open it first. */
function countSteps(): number {
  const copy = join(mkdtempSync(join(tmpdir(), 'tabiki-')), 'copy.db')
  for (const end of ['', '-journal']) {
    if (!answerOf('stat', `${DATABASE}${end}`)) continue
    execFileSync('adb', ['pull', `${DATABASE}${end}`, `${copy}${end}`], {
      stdio: 'pipe',
    })
  }
  const db = new DatabaseSync(copy)
  try {
    const row = db.prepare('SELECT count(*) AS steps FROM _migrations').get()
    return Number(row?.['steps'])
  } catch {
    return 0
  } finally {
    db.close()
  }
}

/** A new app makes its tables at the first start, and a kill can hit each step. */
async function killFirstStarts(): Promise<void> {
  const steps: number[] = []
  for (let index = 0; index < FIRST_STARTS; index++) {
    adb('pm', 'clear', APP)
    startApp()
    // The phone itself waits for the file, because each question to it is slow.
    const seconds = ((index / FIRST_STARTS) * LONGEST_FIRST_SAVE_S).toFixed(2)
    adb(
      `while [ ! -s ${DATABASE} ]; do sleep 0.01; done; ` +
        `sleep ${seconds}; am force-stop ${APP}`,
    )
    steps.push(countSteps())
    const tabiki = await openApp(phone)
    await expect(
      tabiki.getByRole('button', { name: 'New trip or import' }),
    ).toBeEnabled()
    await expect(tabiki.getByText('Your trips did not open')).toHaveCount(0)
    stopApp()
    expect(countSteps()).toBe(migrations.length)
  }
  console.log(
    `OK  Kill the first start: ready steps ${steps.join(', ')} ` +
      `of ${migrations.length}, each next start works`,
  )
  // If no kill came between two steps, this test proves nothing.
  expect(steps.some((count) => count < migrations.length)).toBe(true)
}

/** The app reads its own side of the numbers from its own store. */
async function moveTripsIn(): Promise<void> {
  adb('pm', 'clear', APP)
  const { backup } = await sampleDevice()
  const tabiki = await openApp(phone)
  await tabiki.getByLabel('Choose the backup from the browser').setInputFiles({
    name: 'backup.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(await backup.create()),
  })
  await expect(tabiki.getByText('All numbers are equal.')).toBeVisible({
    timeout: START_LIMIT,
  })
  await phone.screenshot({ path: 'app-check/6-way-over.png' })
  console.log('OK  Bring the trips from the browser, with equal numbers')
}

try {
  // The walk leaves its ticket open, and the page lies behind that window.
  stopApp()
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
      { name: 'Kill the app', times: 20, isSudden: true, run: killApp },
      {
        name: 'Cut the power of the phone',
        times: 6,
        isSudden: true,
        run: cutThePower,
      },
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
  await moveTripsIn()
} catch (error) {
  await phone
    .screenshot({ path: 'app-check/database-fault.png' })
    .catch(() => undefined)
  throw error
} finally {
  await phone.close()
}
