/**
 * Looks what the virtual iPhone of `iphone.ts` may copy to Apple, and opens the app with
 * trips that came from such a copy. A virtual iPhone makes no copy itself, so this script
 * puts the trips there: npx tsx tests/app/iphone-backup.ts <folder of App.app>
 */
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { sampleDevice } from '../helpers/backup-device'
import { APP, launch, PHONE, simctl, untilAppRuns } from './iphone-phone'

const PAGE_MS = 20_000
const END_MS = 2_000
/** The system puts this on each file that stays out of a copy at Apple. */
const STAYS = 'com.apple.metadata:com_apple_backup_excludeItem'
const [built] = process.argv.slice(2)
if (!built) throw new Error('Name the folder of the built App.app.')

const placeOf = (name: string): string => {
  const home = simctl('get_app_container', PHONE, APP, 'data').trim()
  return join(home, 'Library/Application Support', name)
}

function staysOnThePhone(name: string): boolean {
  const notes = execFileSync('xattr', [placeOf(name)], { encoding: 'utf8' })
  return notes.split('\n').includes(STAYS)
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

// The kill test before this one saved tickets, so both folders are there.
check(!staysOnThePhone('database'), 'The trips go into a copy at Apple')
check(staysOnThePhone('tickets'), 'The tickets stay on the phone')

simctl('uninstall', PHONE, APP)
simctl('install', PHONE, built)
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
simctl('uninstall', PHONE, APP)
