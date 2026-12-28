/**
 * Walks through Tabiki on the virtual iPhone, with a trip, a ticket and a saved map. Then
 * it opens all of it without the web: npx tsx tests/app/iphone-walk.ts <folder of App.app>
 *
 * No tool can tap inside the app, so a script in a copy of the app does it. A virtual
 * iPhone has no flight mode. So the page loses the right to use any web address, and it
 * hears that there is no signal.
 */
import { execFileSync } from 'node:child_process'
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { bundlePage } from './database/bundle'
import {
  APP,
  launch,
  PHONE,
  simctl,
  startPhone,
  switchOn,
  untilAppRuns,
} from './iphone-phone'
import { backupBeforeATrip } from './walk/backup'

const OUT = 'app-check'
const LIMIT = 600_000
const END_MS = 2000
/** The map loads its pieces first, and the names come last. */
const MAP_MS = 20_000
/** The map without its roads has some ten colours. The map of a trip has hundreds. */
const COLOURS = 200
const LINE = /WALK (OPEN|MAP|STEP|END|FAULT) (.*)/g
const WEB = / https:\/\/[^\s;"]+/g
const BOOT = /<script\s+src="\/boot\.js">/
const NO_SIGNAL = `Object.defineProperty(Navigator.prototype, 'onLine', { get: () => false })`
const [built] = process.argv.slice(2)
if (!built) throw new Error('Name the folder of the built App.app.')

/** Counts the colours in the part of the screen where the map is. */
function coloursOfTheMap(picture: string): number {
  const file = join(mkdtempSync(join(tmpdir(), 'tabiki-')), 'screen.bmp')
  execFileSync('sips', ['-s', 'format', 'bmp', picture, '--out', file], {
    stdio: 'pipe',
  })
  const bytes = readFileSync(file)
  const [start, wide, high] = [10, 18, 22].map((at) => bytes.readInt32LE(at))
  const step = bytes.readUInt16LE(28) / 8
  const row = Math.ceil((wide * step) / 4) * 4
  const colours = new Set<number>()
  for (let y = 0; y < Math.abs(high); y++) {
    // A picture of this kind can begin with its last line.
    const line = high > 0 ? high - 1 - y : y
    if (y < Math.abs(high) * 0.15 || y > Math.abs(high) * 0.35) continue
    for (let x = Math.round(wide * 0.1); x < wide * 0.9; x++) {
      const at = start + line * row + x * step
      colours.add(
        ((bytes[at] >> 3) << 10) |
          ((bytes[at + 1] >> 3) << 5) |
          (bytes[at + 2] >> 3),
      )
    }
  }
  return colours.size
}

/** Starts the app and waits for the end of the walk. */
async function walk(name: string): Promise<void> {
  const app = launch()
  let log = ''
  app.stdout.on('data', (part: Buffer) => (log += part.toString()))
  await untilAppRuns()
  const end = Date.now() + LIMIT
  const until = async (words: RegExp) => {
    while (!words.test(log) && Date.now() < end) await wait(500)
  }
  const picture = (part: string) => {
    const path = join(OUT, `${name}-${part}.png`)
    simctl('io', PHONE, 'screenshot', path)
    return path
  }
  await until(/WALK (MAP|END|FAULT)/)
  if (/WALK MAP/.test(log)) {
    await wait(MAP_MS)
    const colours = coloursOfTheMap(picture('map'))
    console.log(`${name}: the map has ${colours} colours`)
    if (colours < COLOURS) throw new Error(`The map is empty: ${name}`)
  }
  await until(/WALK (END|FAULT)/)
  picture('end')
  writeFileSync(join(OUT, `${name}.log`), log)
  app.kill()
  await wait(END_MS)
  const lines = [...log.matchAll(LINE)]
  for (const [, kind, text] of lines) console.log(`${name}: ${kind} ${text}`)
  if (lines.at(-1)?.[1] !== 'END') throw new Error(`"${name}" did not end.`)
  console.log(`OK  ${name}`)
}

const copy = join(OUT, 'Walk.app')
mkdirSync(OUT, { recursive: true })
cpSync(built, copy, { recursive: true })
const page = join(copy, 'public', 'index.html')
const html = readFileSync(page, 'utf8')
if (!BOOT.test(html)) throw new Error('The page does not load boot.js.')
const script = '<script src="/walk.js" defer></script></body>'
writeFileSync(page, html.replace('</body>', script))
writeFileSync(
  join(copy, 'public', 'walk.js'),
  await bundlePage('tests/app/walk/page.ts'),
)
writeFileSync(join(copy, 'public', 'no-signal.js'), NO_SIGNAL)
writeFileSync(
  join(copy, 'public', 'walk-backup.zip'),
  await backupBeforeATrip(),
)
await startPhone()
simctl('uninstall', PHONE, APP)
simctl('install', PHONE, copy)
await walk('13-trip-ticket-and-map')
await walk('14-after-a-complete-stop')

const home = simctl('get_app_container', PHONE, APP, 'app').trim()
const installed = join(home, 'public', 'index.html')
const online = readFileSync(installed, 'utf8')
const offline = online
  .replace(WEB, '')
  .replace(BOOT, '<script src="/no-signal.js"></script>$&')
if (online.replace(WEB, '') === online || !offline.includes('no-signal.js'))
  throw new Error('The page has a new content rule.')
writeFileSync(installed, offline)
await walk('15-without-the-web')
simctl('shutdown', PHONE)
switchOn()
await walk('16-without-the-web-after-a-restart')
simctl('uninstall', PHONE, APP)
