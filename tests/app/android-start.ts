/**
 * Starts the build that a person gets, and looks if it opens its database. That build
 * lets no tool look into its pages, so the walk of `android.ts` cannot use it. Then it
 * installs the app again over itself, as a person does with each new version:
 * npx tsx tests/app/android-start.ts copy.apk
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { adb, APP, startApp } from './android-phone'

const OUT = 'app-check'
const LIMIT = 90_000
/** A database with all its tables is larger than this. */
const LEAST_BYTES = 100_000

/** The virtual phone of Google lets the root user look into the app. */
function databaseFile(format: '%s' | '%i'): number {
  try {
    const file = `/data/data/${APP}/databases/tabiki.db`
    return Number(adb('su', '0', 'stat', '-c', format, file))
  } catch {
    return 0
  }
}

async function start(picture: string): Promise<void> {
  startApp()
  const end = Date.now() + LIMIT
  while (databaseFile('%s') < LEAST_BYTES && Date.now() < end) await wait(1000)
  // The page still draws its first picture after the database is ready.
  await wait(5000)
  writeFileSync(
    `${OUT}/${picture}.png`,
    execFileSync('adb', ['exec-out', 'screencap', '-p'], {
      maxBuffer: 50_000_000,
    }),
  )
  const size = databaseFile('%s')
  if (size < LEAST_BYTES) throw new Error(`The database has ${size} bytes.`)
  if (!adb('pidof', APP).trim())
    throw new Error('The app does not run any more.')
  console.log(`OK  The app runs, and its database has ${size} bytes`)
}

const [copy] = process.argv.slice(2)
if (!copy) throw new Error('Name the file of the app.')
mkdirSync(OUT, { recursive: true })
await start('start')
// A new file gets a new number, so the same number means the same trips.
const before = databaseFile('%i')
execFileSync('adb', ['install', '-r', copy], { stdio: 'pipe' })
const after = databaseFile('%i')
if (before !== after) throw new Error('The new version lost the database.')
await start('after-an-update')
console.log('OK  An update keeps the database')
