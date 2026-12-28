/**
 * Starts the build that a person gets, and looks if it opens its trips. That build lets
 * no tool look into its pages, so the walk of `android.ts` cannot use it. Then it
 * installs the app again over itself, as a person does with each new version:
 * npx tsx tests/app/android-start.ts copy.apk
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { adb, APP, startApp, stopApp } from './android-phone'

const OUT = 'app-check'
const LIMIT = 240_000
/** The page says this only after it read an empty database without a fault. */
const READY = 'No trips yet'
const SCREEN = '/sdcard/screen.xml'
/** An exchange rate of no real money. The app keeps it and shows it nowhere. */
const ADD_RATE = `INSERT INTO exchange_rate_cache VALUES ('AAA', 'BBB', 1, '2027-01-01')`
const COUNT_RATE = `SELECT count(*) FROM exchange_rate_cache WHERE base_currency = 'AAA'`

/** Android reads the words on the screen for people who cannot see it. */
function isReady(): boolean {
  try {
    adb('uiautomator', 'dump', SCREEN)
    return adb('cat', SCREEN).includes(READY)
  } catch {
    // Android refuses this as long as something moves on the screen.
    return false
  }
}

async function start(picture: string): Promise<void> {
  startApp()
  const end = Date.now() + LIMIT
  let ready = isReady()
  while (!ready && Date.now() < end) {
    await wait(1000)
    ready = isReady()
  }
  writeFileSync(
    `${OUT}/${picture}.png`,
    execFileSync('adb', ['exec-out', 'screencap', '-p'], {
      maxBuffer: 50_000_000,
    }),
  )
  if (!ready) throw new Error('The app did not show the page of the trips.')
}

/** The virtual phone of Google lets the root user open the database. */
function query(sql: string): string {
  // The app must not write at the same time.
  stopApp()
  const file = `/data/data/${APP}/databases/tabiki.db`
  return adb('su', '0', 'sqlite3', file, `"${sql}"`).trim()
}

const [copy] = process.argv.slice(2)
if (!copy) throw new Error('Name the file of the app.')
mkdirSync(OUT, { recursive: true })
adb('pm', 'clear', APP)
await start('start')
console.log('OK  The app opens its page of the trips')

query(ADD_RATE)
execFileSync('adb', ['install', '-r', copy], { stdio: 'pipe' })
await start('after-an-update')
if (query(COUNT_RATE) !== '1')
  throw new Error('The new version lost the database.')
console.log('OK  An update keeps the database')
