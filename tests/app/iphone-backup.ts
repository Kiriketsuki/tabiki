/**
 * Looks what the virtual iPhone of `iphone.ts` may copy to Apple, and opens the app with
 * trips that came from such a copy. A virtual iPhone makes no copy itself, so this script
 * puts the trips there: npx tsx tests/app/iphone-backup.ts <folder of App.app>
 */
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  utimesSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { sampleDevice } from '../helpers/backup-device'
import { APP, launch, PHONE, simctl, untilAppRuns } from './iphone-phone'

const PAGE_MS = 20_000
const END_MS = 2_000
const BACKGROUND_MS = 10_000
const TWO_DAYS_MS = 172_800_000
/** The system puts this on each file that stays out of a copy at Apple. */
const STAYS = 'com.apple.metadata:com_apple_backup_excludeItem'
const [built] = process.argv.slice(2)
if (!built) throw new Error('Name the folder of the built App.app.')

const folderOfTheApp = (): string =>
  simctl('get_app_container', PHONE, APP, 'data').trim()

const placeOf = (name: string): string =>
  join(folderOfTheApp(), 'Library/Application Support', name)

function hasNote(path: string): boolean {
  const notes = execFileSync('xattr', [path], { encoding: 'utf8' })
  return notes.split('\n').includes(STAYS)
}

const staysOnThePhone = (name: string): boolean => hasNote(placeOf(name))

/** Apple copies nothing of these: "iCloud Backup excludes them by default". */
const NEVER_COPIED = [
  'tmp',
  'Library/Caches',
  // The Mac writes this one. It holds nothing of the app.
  '.com.apple.mobile_container_manager.metadata.plist',
]

/** All files that a copy may take. A note on a folder counts for all that is in it. */
function filesForACopy(home: string, folder = home): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name)
    const name = relative(home, path)
    if (NEVER_COPIED.includes(name) || hasNote(path)) return []
    return entry.isDirectory() ? filesForACopy(home, path) : [name]
  })
}

/** WebKit keeps a file "origin" in the folder of each page, with the day of its start. */
function originFiles(home: string): string[] {
  const all = readdirSync(join(home, 'Library/WebKit'), {
    recursive: true,
    withFileTypes: true,
  })
  return all
    .filter((entry) => entry.isFile() && entry.name === 'origin')
    .map((entry) => join(entry.parentPath, entry.name))
}

function check(isTrue: boolean, words: string): void {
  if (!isTrue) throw new Error(`This is not true: ${words}`)
  console.log(`OK  ${words}`)
}

async function openApp(picture: string): Promise<void> {
  const app = launch()
  app.stdout.resume()
  await untilAppRuns()
  await wait(PAGE_MS)
  simctl('io', PHONE, 'screenshot', join('app-check', `${picture}.png`))
  // The app stops together with the reader of its log.
  app.kill()
  await wait(END_MS)
}

const isOnlyTheDatabase = (names: readonly string[]): boolean =>
  names.length > 0 &&
  names.every((name) =>
    /^Library\/Application Support\/database\/tabiki\.db(-journal)?$/.test(
      name,
    ),
  )

// The kill test before this one saved tickets, so both folders are there.
check(!staysOnThePhone('database'), 'The trips go into a copy at Apple')
check(staysOnThePhone('tickets'), 'The tickets stay on the phone')

simctl('uninstall', PHONE, APP)
simctl('install', PHONE, built)
// WebKit makes its folder in the first session, after the app looked for it.
const firstSession = launch()
firstSession.stdout.resume()
await untilAppRuns()
await wait(PAGE_MS)
const webFolder = join(folderOfTheApp(), 'Library/WebKit')
console.log(`Our note at the first start: ${hasNote(webFolder)}`)
simctl('launch', PHONE, 'com.apple.Preferences')
await wait(BACKGROUND_MS)
check(hasNote(webFolder), 'The note is there when another app is in front')
firstSession.kill()
await wait(END_MS)
await openApp('6-a-new-phone')
check(existsSync(placeOf('this-phone')), 'A new app leaves its mark')
check(staysOnThePhone('this-phone'), 'The mark stays on the phone')

const copy = join(mkdtempSync(join(tmpdir(), 'tabiki-')), 'copy.db')
const { sql } = await sampleDevice({ path: copy })
sql.close()
rmSync(placeOf('this-phone'))
copyFileSync(copy, placeOf('database/tabiki.db'))
await openApp('7-trips-are-back')
check(
  !existsSync(placeOf('this-phone')),
  'The words stay until a person read them',
)

// WebKit puts its folders back into the copy one day after the first start.
const home = folderOfTheApp()
const origins = originFiles(home)
check(origins.length > 0, 'The web view has its own files')
const before = new Date(Date.now() - TWO_DAYS_MS)
for (const file of origins) utimesSync(file, before, before)
check(
  origins.every(
    (file) => statSync(file).birthtimeMs <= before.getTime() + 1000,
  ),
  'The files of the web view look two days old',
)
await openApp('8-two-days-later')
const notes = origins.map((file) => hasNote(dirname(file)))
console.log(`Folders of the pages that WebKit still keeps out: ${notes.join()}`)
// WebKit does this itself after a day. A slow phone did not reach it in one of two runs.
for (const folder of origins.map(dirname))
  if (hasNote(folder)) execFileSync('xattr', ['-d', STAYS, folder])
await openApp('9-without-the-notes-of-webkit')
check(
  origins.some((file) => !hasNote(dirname(file))),
  'A folder of the web view has no note of its own',
)
check(
  filesForACopy(home, dirname(origins[0])).length > 0,
  'Without our note, files of the web view go into a copy',
)
const names = filesForACopy(home)
console.log(`These files may go into a copy: ${names.join(', ')}`)
check(isOnlyTheDatabase(names), 'Only the database goes into a copy')
simctl('uninstall', PHONE, APP)
