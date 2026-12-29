/**
 * On a fresh virtual phone, install an update without clearing the data.
 * npx tsx tests/app/android-update.ts older.apk newer.apk
 */
import { execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { adb, APP, startApp, startFlightMode, stopApp } from './android-phone'
import { NOTE_MS, share } from './android-share'
import { checkTarget, checkTrip, EDIT, ROWS, TEST_APP } from './update/check'
import {
  chooseBackup,
  findStop,
  picture,
  SAMPLE,
  see,
  tap,
} from './update/screen'
import { backupBeforeATrip } from './walk/backup'

function report(apk: string) {
  const folder = join(process.env.ANDROID_HOME ?? '', 'build-tools')
  const aapt = readdirSync(folder)
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
    .map((name) => join(folder, name, 'aapt'))
    .find((path) => existsSync(path))
  if (!aapt) throw new Error('The Android build tools must include aapt.')
  return execFileSync(aapt, ['dump', 'badging', resolve(apk)], {
    encoding: 'utf8',
  })
}

function install(file: string, build: number, update = false) {
  execFileSync('adb', ['install', ...(update ? ['-r'] : []), resolve(file)], {
    stdio: 'pipe',
    timeout: 240_000,
  })
  const installed = /versionCode=(\d+)/.exec(adb('dumpsys', 'package', APP))
  if (Number(installed?.[1]) !== build)
    throw new Error(`Android did not install build ${build}.`)
  console.log(`OK  Android installed build ${build}.`)
}

async function restore() {
  const folder = mkdtempSync(join(tmpdir(), 'tabiki-update-'))
  const zip = join(folder, 'update-trip.zip')
  try {
    writeFileSync(zip, await backupBeforeATrip())
    execFileSync('adb', ['push', zip, '/sdcard/Download/update-trip.zip'])
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
  startApp()
  await see(/No trips yet/)
  await chooseBackup()
}

async function openDay() {
  await tap(SAMPLE)
  await tap(/^Day 1 /)
}

async function editStop() {
  await openDay()
  await findStop(/Metro to the hotel/)
  await tap(/Metro to the hotel/)
  await tap(/^Edit$/)
  await see(/^Edit stop$/)
  await tap(/^Metro to the hotel$/)
  adb('input', 'keycombination', 'KEYCODE_CTRL_LEFT', 'KEYCODE_A')
  adb('input', 'text', EDIT)
  await see(/^TrainToBelem$/)
  if (adb('dumpsys', 'input_method').includes('mInputShown=true'))
    adb('input', 'keyevent', 'KEYCODE_BACK')
  await tap(/^Save$/)
  await see(/TrainToBelem/)
  await picture('before')
}

/** Read only when Tabiki has stopped. Include every stop and every attachment. */
function savedTrip(before?: string) {
  stopApp()
  const file = `/data/data/${APP}/databases/tabiki.db`
  const rows = adb('su', '0', 'sqlite3', '-readonly', file, `"${ROWS}"`).trim()
  checkTrip(rows, before)
  console.log(
    'OK  The 40 stops include the edit. Only the original ticket has a booking.',
  )
  return rows
}

const [older, newer] = process.argv.slice(2)
if (APP !== TEST_APP || !older || !newer)
  throw new Error('Name two APK files of Tabiki Test.')
const { from, to } = checkTarget(
  adb('getprop', 'ro.kernel.qemu').trim(),
  adb('pm', 'list', 'packages', APP).trim(),
  report(older),
  report(newer),
)
mkdirSync('app-check', { recursive: true })
await startFlightMode()
try {
  install(older, from)
  await restore()
  await editStop()
  share('waiting.pdf')
  await see(/Which booking gets this file/)
  await picture('waiting')
  await wait(NOTE_MS)
  const before = savedTrip()
  install(newer, to, true)
  startApp()
  await see(/Tabiki closed while/)
  await see(/waiting\.pdf/)
  await see(/waited for a booking/)
  await picture('notice')
  await tap(/^OK$/)
  await openDay()
  await findStop(/TrainToBelem/)
  await picture('after')
  savedTrip(before)
  console.log(
    'OK  The update kept the name of the waiting file and every stop in flight mode.',
  )
} catch (error) {
  await picture('fault').catch(() => undefined)
  throw error
}
