/**
 * Starts the build that a person gets and reads the screen without a debugger.
 * Then it installs the app over itself, as a person does with each new version:
 * npx tsx tests/app/android-start.ts copy.apk
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { adb, APP, startApp, stopApp } from './android-phone'
import { takePicture } from './android-windows'

const OUT = 'app-check'
const LIMIT = 240_000
/** The page says this only after it read an empty database without a fault. */
const READY = 'No trips yet'
/** Android can still draw the launch picture after the page reports its words. */
const SCREEN_MS = 5000
/** An exchange rate of no real money. The app keeps it and shows it nowhere. */
const ADD_RATE = `INSERT INTO exchange_rate_cache VALUES ('AAA', 'BBB', 1, '2027-01-01')`
const COUNT_RATE = `SELECT count(*) FROM exchange_rate_cache WHERE base_currency = 'AAA'`

/** Android reads the words on the screen for people who cannot see it. */
function isReady(picture: string): boolean {
  try {
    // A failed dump can leave the words from the start before the update.
    const screen = `/sdcard/tabiki-${picture}-${Date.now()}.xml`
    adb('uiautomator', 'dump', screen)
    return adb('cat', screen).includes(READY)
  } catch {
    // Android refuses this as long as something moves on the screen.
    return false
  }
}

/** Without Playwright, because this build lets no tool look into its pages. */
function screenshot({ path }: { path?: string } = {}): Promise<Buffer> {
  const picture = execFileSync('adb', ['exec-out', 'screencap', '-p'], {
    maxBuffer: 50_000_000,
  })
  if (path) writeFileSync(path, picture)
  return Promise.resolve(picture)
}

async function start(picture: string): Promise<void> {
  startApp()
  const end = Date.now() + LIMIT
  let ready = isReady(picture)
  while (!ready && Date.now() < end) {
    await wait(1000)
    ready = isReady(picture)
  }
  if (ready) await wait(SCREEN_MS)
  const path = `${OUT}/${picture}.png`
  if (ready) await takePicture({ screenshot }, path)
  else await screenshot({ path })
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
execFileSync('bash', ['tests/app/install-android.sh', copy, '-r'], {
  stdio: 'pipe',
})
await start('after-an-update')
if (query(COUNT_RATE) !== '1')
  throw new Error('The new version lost the database.')
console.log('OK  An update keeps the database')
