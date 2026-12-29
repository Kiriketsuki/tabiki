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
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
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
import { backupBeforeATrip, twoTrips } from './walk/backup'
import { checkDayPicture } from './walk/day-picture'
import { missingLine, type Phase, SAID } from './walk/lines'

const OUT = 'app-check'
const LIMIT = 900_000
const END_MS = 2000
/** The map loads its pieces first, and the names come last. */
const MAP_MS = 20_000
/** Where the small map of a day stands, as parts of the screen. */
const DAY_MAP = { left: 0.06, right: 0.36, top: 0.4, bottom: 0.7 }
const LINE = /WALK (OPEN|LICENCES|MAP|DAY|STEP|END|FAULT) (.*)/g
const WEB = / https:\/\/[^\s;"]+/g
const BOOT = /<script\s+src="\/boot\.js">/
const NO_SIGNAL = `Object.defineProperty(Navigator.prototype, 'onLine', { get: () => false })`
const [built] = process.argv.slice(2)
if (!built) throw new Error('Name the folder of the built App.app.')

/** Counts the colours in the small map of a day, and measures the largest one. */
function coloursOfTheDay(picture: string): {
  readonly colours: number
  readonly largest: number
} {
  const file = join(mkdtempSync(join(tmpdir(), 'tabiki-')), 'screen.bmp')
  execFileSync('sips', ['-s', 'format', 'bmp', picture, '--out', file], {
    stdio: 'pipe',
  })
  const bytes = readFileSync(file)
  const [start, wide, high] = [10, 18, 22].map((at) => bytes.readInt32LE(at))
  const step = bytes.readUInt16LE(28) / 8
  const row = Math.ceil((wide * step) / 4) * 4
  const points = new Map<number, number>()
  const { left, right, top, bottom } = DAY_MAP
  const lines = Math.abs(high)
  for (let y = Math.round(lines * top); y < lines * bottom; y++) {
    // A picture of this kind can begin with its last line.
    const line = high > 0 ? high - 1 - y : y
    for (let x = Math.round(wide * left); x < wide * right; x++) {
      const at = start + line * row + x * step
      const colour =
        ((bytes[at] >> 3) << 10) |
        ((bytes[at + 1] >> 3) << 5) |
        (bytes[at + 2] >> 3)
      points.set(colour, (points.get(colour) ?? 0) + 1)
    }
  }
  const counts = [...points.values()]
  const all = counts.reduce((sum, count) => sum + count, 0)
  return { colours: counts.length, largest: Math.max(...counts) / all }
}

/** The simulator PID came from launchctl. Check that the same app still owns it. */
function identity(pid: number): string {
  if (!Number.isInteger(pid) || pid <= 1) throw new Error('No app process.')
  const stamp = execFileSync(
    '/bin/ps',
    ['-ww', '-p', String(pid), '-o', 'lstart=', '-o', 'comm='],
    { encoding: 'utf8', stdio: 'pipe' },
  ).trim()
  if (!stamp) throw new Error('The app process ended.')
  return stamp
}

/** Plant a camera file after launch, so the start cannot remove it for the delete. */
function checkFolders(before: boolean) {
  const data = simctl('get_app_container', PHONE, APP, 'data').trim()
  const photos = join(data, 'tmp', 'WKWebFileUpload-Q4s59Kpw')
  const support = readdirSync(join(data, 'Library', 'Application Support'))
  if (before) {
    if (!support.includes('tickets'))
      throw new Error('Missing tickets before the delete.')
    mkdirSync(photos)
    writeFileSync(join(photos, 'image.jpg'), 'camera')
    writeFileSync(join(photos, 'keep.jpg'), 'another picture')
    return
  }
  if (support.includes('tickets') || support.includes('tickets-waiting'))
    throw new Error('A ticket folder stayed after the delete.')
  if (
    readdirSync(photos).join() !== 'keep.jpg' ||
    readFileSync(join(photos, 'keep.jpg'), 'utf8') !== 'another picture'
  )
    throw new Error('Delete all trips must remove only the camera file.')
  console.log(
    'OK  The tickets and the temporary photo are gone. The other picture stays.',
  )
}

type Close = 'stop' | 'home' | 'later'

let lastPid = 0

/** During launch the simulator can still list the app from the previous step. */
async function freshProcess() {
  const end = Date.now() + 30_000
  do {
    const pid = await untilAppRuns()
    if (pid !== lastPid) {
      lastPid = pid
      return pid
    }
    await wait(100)
  } while (Date.now() < end)
  throw new Error('The simulator still lists the previous app.')
}

async function walk(name: string, phase: Phase, how?: Close): Promise<void> {
  // Look up the folder once. A simctl query can take longer than the delay under test.
  const root = simctl('get_app_container', PHONE, APP, 'app').trim()
  const fileForThePage = (part: string) => join(root, 'public', part + '.txt')
  if (how) rmSync(fileForThePage('seen-driver'), { force: true })
  if (phase === 'delete-all')
    rmSync(fileForThePage('seen-files'), { force: true })
  for (const part of ['licences', 'map', 'day'])
    rmSync(fileForThePage(`seen-${part}`), { force: true })
  writeFileSync(fileForThePage('walk-phase'), phase)
  const app = launch()
  let log = ''
  const keepLog = () => writeFileSync(join(OUT, `${name}.log`), log)
  app.stdout.on('data', (part: Buffer) => (log += part.toString()))
  // The cold start and restore can take minutes. The stop clock starts on the page.
  const end = Date.now() + LIMIT
  const until = async (words: RegExp) => {
    while (!words.test(log) && Date.now() < end) await wait(how ? 10 : 500)
  }
  const picture = (part: string) => {
    const path = join(OUT, `${name}-${part}.png`)
    simctl('io', PHONE, 'screenshot', path)
    return path
  }
  try {
    if (how) {
      await until(new RegExp('WALK (OPEN ' + phase + '|FAULT)'))
      if (!log.includes('WALK OPEN ' + phase))
        throw new Error('The new page did not announce its step.')
    }
    const pid = how ? await freshProcess() : await untilAppRuns()
    const started = how ? identity(pid) : ''
    if (how) writeFileSync(fileForThePage('seen-driver'), 'driver')
    if (phase === 'delete-all') {
      await until(new RegExp('WALK (' + SAID.question + '|FAULT|END)'))
      if (log.includes('WALK ' + SAID.question)) {
        checkFolders(true)
        picture('question')
        writeFileSync(fileForThePage('seen-files'), 'files')
      }
    }
    if (phase === 'offline') {
      await until(/WALK (LICENCES|MAP|END|FAULT)/)
      if (/WALK LICENCES/.test(log)) {
        picture('licences')
        writeFileSync(fileForThePage('seen-licences'), 'licences')
      }
    }
    await until(/WALK (MAP|END|FAULT)/)
    if (/WALK MAP/.test(log)) {
      await wait(MAP_MS)
      picture('map')
      writeFileSync(fileForThePage('seen-map'), 'map')
      await until(/WALK (DAY|FAULT)/)
      await wait(MAP_MS)
      await checkDayPicture(
        name,
        (part) => {
          const result = coloursOfTheDay(picture(part))
          const { colours, largest } = result
          console.log(
            `${name}: the map of the ${part} has ${colours} colours, the largest has ${(largest * 100).toFixed(1)} %`,
          )
          return result
        },
        keepLog,
      )
      writeFileSync(fileForThePage('seen-day'), 'day')
    }
    await until(/WALK (END|FAULT)/)
    if (how && !log.includes('WALK FAULT')) {
      if (!log.includes('WALK END'))
        throw new Error(name + ' did not finish within the page limit.')
      await until(/WALK END [^\r\n]* at \d{13}/)
      const sent = Number(/WALK END [^\r\n]* at (\d{13})/.exec(log)?.[1])
      const missing = missingLine(phase, log)
      if (missing) throw new Error('Missing page check: ' + missing)
      if (!sent || sent > Date.now())
        throw new Error('No valid time for the final page check.')
      // Keep all screenshots and simulator queries out of the direct stop.
      if (how !== 'stop') simctl('launch', PHONE, 'com.apple.springboard')
      const home = Date.now()
      if (how === 'later') {
        picture('home')
        await wait(Math.max(0, home + 10_000 - Date.now()))
      }
      if (identity(pid) !== started || app.exitCode !== null || app.signalCode)
        throw new Error('The app ended before its restart.')
      process.kill(pid, 'SIGKILL')
      const stopped = Date.now()
      const pageMs = stopped - sent
      const signalMs = stopped - home
      if (pageMs < 0 || signalMs < 0)
        throw new Error('The stop clock went backwards.')
      console.log(`${name} ms from page ${pageMs}, from signal ${signalMs}`)
    } else {
      picture('end')
      app.kill()
    }
  } finally {
    // A missing process or failed signal must leave the page checks available.
    keepLog()
  }
  await wait(END_MS)
  const lines = [...log.matchAll(LINE)]
  for (const [, kind, text] of lines) console.log(`${name}: ${kind} ${text}`)
  const missing = missingLine(phase, log)
  if (missing) throw new Error(`"${name}" did not say: ${missing}`)
  if (phase === 'delete-all') checkFolders(false)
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
await startPhone()
simctl('uninstall', PHONE, APP)

// Start each of the three cases with a fresh copy and two fictional trips.
const offline = (online: string) => {
  const result = online
    .replace(WEB, '')
    .replace(BOOT, '<script src="/no-signal.js"></script>$&')
  if (online.replace(WEB, '') === online || !result.includes('no-signal.js'))
    throw new Error('The page has a new content rule.')
  return result
}
const pageWithWalk = readFileSync(page, 'utf8')
writeFileSync(page, offline(pageWithWalk))
writeFileSync(join(copy, 'public', 'walk-backup.zip'), await twoTrips())
const failures: unknown[] = []
for (const how of ['stop', 'home', 'later'] as const) {
  simctl('install', PHONE, copy)
  try {
    await walk('17-delete-one-trip-' + how, 'delete-one', how)
    await walk('18-delete-all-trips-' + how, 'delete-all', how)
    await walk('19-no-trips-after-a-restart-' + how, 'empty')
  } catch (error) {
    console.log('Check the iPhone pictures of ' + how)
    failures.push(error)
  } finally {
    simctl('uninstall', PHONE, APP)
  }
}
writeFileSync(page, pageWithWalk)
writeFileSync(
  join(copy, 'public', 'walk-backup.zip'),
  await backupBeforeATrip(),
)
simctl('install', PHONE, copy)
await walk('13-trip-ticket-and-map', 'setup')
// A camera needs a real iPhone. Leave a file as WebKit does when the app ends mid-save.
const data = simctl('get_app_container', PHONE, APP, 'data').trim()
const camera = join(data, 'tmp', 'WKWebFileUpload-1234ABcd')
mkdirSync(camera)
writeFileSync(join(camera, 'image.jpg'), 'a photo')
writeFileSync(join(camera, 'keep.jpg'), 'another picture')
await walk('14-after-a-complete-stop', 'open')
if (
  existsSync(join(camera, 'image.jpg')) ||
  !existsSync(join(camera, 'keep.jpg'))
)
  throw new Error('The app must remove only the temporary camera photo.')
console.log('OK  The next start removes the temporary camera photo')

const home = simctl('get_app_container', PHONE, APP, 'app').trim()
const installed = join(home, 'public', 'index.html')
const online = readFileSync(installed, 'utf8')
writeFileSync(installed, offline(online))
await walk('15-without-the-web', 'offline')
simctl('shutdown', PHONE)
switchOn()
await walk('16-without-the-web-after-a-restart', 'offline')
simctl('uninstall', PHONE, APP)

if (failures.length) throw new AggregateError(failures, 'Check each restart.')
