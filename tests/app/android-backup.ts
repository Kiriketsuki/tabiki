/**
 * Lets a virtual Android phone copy the trips, removes the app and installs it again, as
 * on a new phone. Android itself keeps the copy here, and nothing goes to Google:
 * npx tsx tests/app/android-backup.ts app-debug.apk
 * The way of the test: https://developer.android.com/identity/data/testingbackup
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { expect, type Page } from '@playwright/test'
import { MAX_ATTACHMENT_BYTES } from '@/domains/booking/services/AttachmentService'
import { sampleDevice } from '../helpers/backup-device'
import {
  adb,
  APP,
  connect,
  ignoreClosedConnections,
  openApp,
  START_LIMIT,
  stopApp,
} from './android-phone'
import {
  answerOf,
  atOnce,
  becomeRoot,
  DATABASE,
  hasHalfSave,
} from './android-root'
import { bundlePage } from './database/bundle'
import { testDatabase } from './database/kill-test'

const OUT = 'app-check'
const KEEPER = 'com.android.localtransport/.LocalTransport'
/** The keeper writes the copy here exactly as our app gives it, and encrypts nothing. */
const KEPT = '/data/data/com.android.localtransport'
const TICKETS = `/data/data/${APP}/files/tickets`
const BOOKING = '/trips/portugal-sample/bookings/sample-flight-out'
const LARGE = ['large-1.pdf', 'large-2.pdf']
const STOPS = 40
const PIN = '1234'
const HOME_MS = 500
const MOVES = 12
/** Very short, because a copy must hold the journal of a save at least once. */
const LONGEST_AIM_S = 0.005

type Way =
  | 'is_encrypted=true'
  | 'is_encrypted=false'
  | 'is_device_transfer=true'

const [apk] = process.argv.slice(2)
if (!apk) throw new Error('Name the file of the app.')

/** Android copies no app that a person stopped by force, so the app only leaves. */
async function leaveApp(): Promise<void> {
  adb('input', 'keyevent', 'KEYCODE_HOME')
  await wait(HOME_MS)
}

/**
 * Copies the app, removes it and installs it again. Gives the words of Android. An
 * install always takes the rules for a copy at Google. A move from phone to phone is a
 * restore of its own, with the rules for a transfer.
 */
function moveToANewPhone(way: Way): string {
  const isTransfer = way === 'is_device_transfer=true'
  adb('bmgr', 'wipe', KEEPER, APP)
  adb('bmgr', 'autorestore', String(!isTransfer))
  adb('settings', 'put', 'secure', 'backup_local_transport_parameters', way)
  const answer = execFileSync('adb', ['shell', 'bmgr', 'backupnow', APP], {
    encoding: 'utf8',
    timeout: 300_000,
  })
  execFileSync('adb', ['uninstall', APP], { stdio: 'pipe' })
  execFileSync('adb', ['install', apk], { stdio: 'pipe', timeout: 300_000 })
  if (isTransfer) {
    const [, copy] =
      /^\s*([0-9a-f]+) : /m.exec(adb('bmgr', 'list', 'sets')) ?? []
    if (!copy) throw new Error('Android does not find its own copy.')
    adb('bmgr', 'restore', copy, APP)
  }
  return answer
}

const wasCopied = (answer: string) =>
  answer.includes(`Package ${APP} with result: Success`)

/** The names of all files that left the app. Android adds one file with its own notes. */
function filesInCopy(): string[] {
  const copy = answerOf('find', KEPT, '-path', `'*/_full/${APP}'`)
  if (!copy) return []
  return adb('tar', '-tf', copy)
    .split('\n')
    .map((name) => name.trim().replace(`apps/${APP}/`, ''))
    .filter((name) => name && name !== '_manifest' && !name.endsWith('/'))
}

const isDatabase = (name: string) => /^db\/tabiki\.db(-journal)?$/.test(name)

const isThere = (path: string) => answerOf('ls', '-d', path) === path

const { backup } = await sampleDevice()
/** The backup file of the person. It holds the trips and one small ticket. */
const OWN_FILE = {
  name: 'backup.zip',
  mimeType: 'application/zip',
  buffer: Buffer.from(await backup.create()),
}

async function bringTrips(page: Page): Promise<void> {
  await page
    .getByLabel('Choose the backup from the browser')
    .setInputFiles(OWN_FILE)
  await expect(page.getByText('All numbers are equal.')).toBeVisible({
    timeout: START_LIMIT,
  })
}

async function addLargeTickets(page: Page): Promise<void> {
  const folder = mkdtempSync(join(tmpdir(), 'tabiki-'))
  await page.goto(new URL(BOOKING, page.url()).href)
  for (const name of LARGE) {
    const path = join(folder, name)
    writeFileSync(path, Buffer.alloc(MAX_ATTACHMENT_BYTES, name))
    await page.locator('input[accept*=".pdf"]').setInputFiles(path)
    await expect(
      page.getByRole('button', { name: `Open ${name}` }),
    ).toBeVisible({ timeout: START_LIMIT })
  }
}

async function countStops(page: Page): Promise<void> {
  await page
    .locator('.field-journal')
    .getByRole('button', { name: 'Portugal Sample' })
    .first()
    .click()
  await page.getByRole('button', { name: 'Open all days' }).click()
  await expect(page.locator('[data-item-id]')).toHaveCount(STOPS, {
    timeout: START_LIMIT,
  })
}

/** The sentence must be true for this phone, so each setting has its own one. */
async function checkSettings(page: Page): Promise<void> {
  const says = async (words: string) => {
    await page.goto(new URL('/settings', page.url()).href)
    await expect(page.getByText(words)).toBeVisible({ timeout: START_LIMIT })
  }
  await says('This phone has no screen lock')
  adb('locksettings', 'set-pin', PIN)
  try {
    await says('it can also save your trips')
  } finally {
    adb('locksettings', 'clear', '--old', PIN)
  }
}

mkdirSync(OUT, { recursive: true })
ignoreClosedConnections()
await becomeRoot()
const phone = await connect()
adb('bmgr', 'enable', 'true')
expect(adb('bmgr', 'transport', KEEPER)).toContain('Selected transport')

try {
  adb('pm', 'clear', APP)
  let page = await openApp(phone)
  await bringTrips(page)
  await addLargeTickets(page)
  await checkSettings(page)
  console.log('OK  Settings tells the truth about the copy of this phone')

  await leaveApp()
  const answer = moveToANewPhone('is_encrypted=true')
  if (!wasCopied(answer)) throw new Error(`Android made no copy: ${answer}`)
  const copied = filesInCopy()
  expect(copied).toContain('db/tabiki.db')
  expect(copied.filter((name) => !isDatabase(name))).toEqual([])
  console.log(
    `OK  Only this leaves the phone, and only encrypted: ${copied.join()}`,
  )
  expect(isThere(DATABASE)).toBe(true)
  expect(isThere(TICKETS)).toBe(false)
  page = await openApp(phone)
  await expect(page.getByText('Your trips are back')).toBeVisible({
    timeout: START_LIMIT,
  })
  await expect(page.getByText('3 tickets are missing.')).toBeVisible()
  for (const name of LARGE)
    await expect(page.getByText(name, { exact: true })).toBeVisible()
  await phone.screenshot({ path: `${OUT}/8-trips-are-back.png` })
  await page
    .getByLabel('Choose the backup file with the tickets')
    .setInputFiles(OWN_FILE)
  await expect(page.getByText('2 tickets are missing.')).toBeVisible({
    timeout: START_LIMIT,
  })
  await expect(page.getByText('ticket.pdf', { exact: true })).toHaveCount(0)
  await countStops(page)
  console.log('OK  A copy brings all stops back and names 3 missing tickets')
  console.log('OK  A backup file brings its ticket back, and no trip changes')

  await leaveApp()
  moveToANewPhone('is_encrypted=false')
  expect(filesInCopy()).toEqual([])
  expect(isThere(DATABASE)).toBe(false)
  console.log('OK  Nothing leaves the phone when the copy is not encrypted')

  const testPage = await bundlePage()
  let halfSaves = 0
  await testDatabase(
    {
      async start(onLine) {
        const tabiki = await openApp(phone)
        tabiki.on('console', (message) => onLine(message.text()))
        // The page saves without an end, so nobody waits for it.
        void tabiki.evaluate(testPage).catch(() => undefined)
      },
      hasHalfSave,
    },
    [
      {
        name: 'Move to a new phone without Google',
        times: MOVES,
        isSudden: true,
        async run(isAimed) {
          await leaveApp()
          adb(atOnce(isAimed, `kill -9 $(pidof ${APP})`, LONGEST_AIM_S))
          const isHalf = hasHalfSave()
          const words = moveToANewPhone('is_device_transfer=true')
          if (!wasCopied(words)) throw new Error(`No copy: ${words}`)
          const names = filesInCopy()
          expect(names.some((name) => name.startsWith('f/tickets/'))).toBe(true)
          expect(names.includes('db/tabiki.db-journal')).toBe(isHalf)
          if (isHalf) halfSaves++
        },
      },
    ],
  )
  if (!halfSaves) throw new Error('No copy came from the middle of a save.')
  console.log(
    `OK  ${halfSaves} copies held half a save, and each trip came whole`,
  )
} catch (error) {
  await phone
    .screenshot({ path: `${OUT}/backup-fault.png` })
    .catch(() => undefined)
  throw error
} finally {
  stopApp()
  await phone.close()
}
