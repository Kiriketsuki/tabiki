/**
 * Walks through Tabiki on the virtual iPhone, with a trip, a ticket and a saved map. Then
 * it opens all of it without the web: npx tsx tests/app/iphone-walk.ts <folder of App.app>
 *
 * A script in a copy of the app checks the page. XCTest taps in Files. A virtual
 * iPhone has no flight mode. So the page loses the right to use any web address, and it
 * hears that there is no signal.
 */
import { execFileSync } from 'node:child_process'
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { bundlePage } from './database/bundle'
import { unpackBackup } from '../../src/domains/trip-data/adapters/backup-archive'
import { chooseFiles } from './iphone-picker'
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
// A slow simulator can select the text of the Import link on the first tap.
// Start at the file page once. The restart must open the normal list of trips.
const PICKER_START = `
if (!localStorage.getItem('picker-started')) {
  localStorage.setItem('picker-started', '1')
  history.replaceState(null, '', '/import')
}
`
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

/** The page reads these files, for example to go on only after a picture. */
const fileForThePage = (name: string): string => {
  const app = simctl('get_app_container', PHONE, APP, 'app').trim()
  return join(app, 'public', `${name}.txt`)
}

const exportFolder = () =>
  join(
    simctl('get_app_container', PHONE, APP, 'data').trim(),
    'Library/Caches/tabiki-exports',
  )

/** Files has the complete ZIP. A tap on Save still needs a person. */
async function checkFileInPicker() {
  const folder = exportFolder()
  const limit = Date.now() + 60_000
  const zip = () => {
    if (!existsSync(folder)) return
    const [id] = readdirSync(folder)
    if (!id) return
    const entry = readdirSync(join(folder, id)).find((name) =>
      /^tabiki-\d{4}-\d\d-\d\d\.zip$/.test(name),
    )
    if (entry) return join(folder, id, entry)
  }
  let file = zip()
  while ((!file || !statSync(file).size) && Date.now() < limit) {
    await wait(250)
    file = zip()
  }
  if (!file) throw new Error('No ZIP for Files.')
  await wait(4000)
  const { trips, attachments, leftOut } = await unpackBackup(
    new Uint8Array(readFileSync(file)),
  )
  const ticket = attachments.get('sample-flight-out/ticket.pdf')
  if (
    trips.length !== 1 ||
    trips[0]?.trip.id !== 'portugal-sample' ||
    trips[0].items.length !== 40 ||
    leftOut?.files.length ||
    leftOut?.trips.length ||
    !ticket ||
    !readFileSync('tests/fixtures/UniJIS-UTF16-H.pdf').equals(ticket)
  )
    throw new Error('Files needs the whole trip with the original ticket.')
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

/** Starts the app and waits for the end of the walk. */
async function walk(name: string, phase: Phase): Promise<void> {
  if (phase === 'delete-all')
    rmSync(fileForThePage('seen-files'), { force: true })
  for (const part of ['licences', 'map', 'day'])
    rmSync(fileForThePage(`seen-${part}`), { force: true })
  writeFileSync(fileForThePage('walk-phase'), phase)
  const app = launch()
  let log = ''
  const keepLog = () => writeFileSync(join(OUT, `${name}.log`), log)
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
  if (phase === 'report' && !log.includes('WALK FAULT')) {
    const data = simctl('get_app_container', PHONE, APP, 'data').trim()
    const file = join(data, 'tmp/tabiki-reports/tabiki-report.txt')
    const limit = Date.now() + 30_000
    while (!existsSync(file) && Date.now() < limit) await wait(250)
    const report = readFileSync(file, 'utf8')
    if (
      !report.includes('Stops: 40') ||
      /Portugal|Lisbon|EXAMPLE1|ticket\.pdf/.test(report)
    ) {
      throw new Error('The report must hold only counts from the trip.')
    }
    // Give the system menu time to appear on the screen.
    await wait(4_000)
  }
  if (phase === 'save' && !log.includes('WALK FAULT')) await checkFileInPicker()
  if (
    (phase === 'setup' || phase === 'save-restart' || phase === 'cleanup') &&
    existsSync(exportFolder())
  )
    throw new Error('The private copy stayed on the phone.')
  // Let WebKit write the sample maps and sign-in before the first stop.
  if (phase === 'two-trips') await wait(10_000)
  picture('end')
  keepLog()
  app.kill()
  await wait(END_MS)
  const lines = [...log.matchAll(LINE)]
  for (const [, kind, text] of lines) console.log(`${name}: ${kind} ${text}`)
  const missing = missingLine(phase, log)
  if (missing) throw new Error(`"${name}" did not say: ${missing}`)
  if (phase === 'delete-all') checkFolders(false)
  console.log(`OK  ${name}`)
}

function offlinePage(source: string) {
  const offline = source
    .replace(WEB, '')
    .replace(BOOT, '<script src="/no-signal.js"></script>$&')
  if (source.replace(WEB, '') === source || !offline.includes('no-signal.js'))
    throw new Error('The page has a new content rule.')
  return offline
}

const copy = join(OUT, 'Walk.app')
mkdirSync(OUT, { recursive: true })
cpSync(built, copy, { recursive: true })
const page = join(copy, 'public', 'index.html')
const html = readFileSync(page, 'utf8')
if (!BOOT.test(html)) throw new Error('The page does not load boot.js.')

// Only this first installation starts on Import. XCTest uses the real Files dialog.
await startPhone()
simctl('uninstall', PHONE, APP)
const signalFile = join(copy, 'public', 'no-signal.js')
writeFileSync(signalFile, NO_SIGNAL + PICKER_START)
writeFileSync(page, offlinePage(html))
simctl('install', PHONE, copy)
chooseFiles()
simctl('uninstall', PHONE, APP)
simctl('uninstall', PHONE, 'app.tabiki.samples')
writeFileSync(signalFile, NO_SIGNAL)

const script = '<script src="/walk.js" defer></script></body>'
writeFileSync(page, html.replace('</body>', script))
writeFileSync(
  join(copy, 'public', 'walk.js'),
  await bundlePage('tests/app/walk/page.ts'),
)
writeFileSync(
  join(copy, 'public', 'walk-backup.zip'),
  await backupBeforeATrip(),
)
simctl('install', PHONE, copy)
await walk('13-trip-ticket-and-map', 'setup')
// A camera needs a real iPhone. Leave a file as WebKit does when the app ends mid-save.
const cameraData = simctl('get_app_container', PHONE, APP, 'data').trim()
const camera = join(cameraData, 'tmp', 'WKWebFileUpload-1234ABcd')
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
const offline = offlinePage(readFileSync(installed, 'utf8'))
writeFileSync(installed, offline)
await walk('15-without-the-web', 'offline')
simctl('shutdown', PHONE)
switchOn()
await walk('16-without-the-web-after-a-restart', 'offline')
await walk('16-save-in-files', 'save')
await walk('16-stop-with-files-open', 'save-restart')
await walk('17-report-menu', 'report')
const data = simctl('get_app_container', PHONE, APP, 'data').trim()
const reports = join(data, 'tmp/tabiki-reports')
mkdirSync(reports, { recursive: true })
writeFileSync(join(reports, 'tabiki-report.txt'), 'Sample report')
chmodSync(reports, 0o500)
try {
  await walk('18-delete-with-a-read-only-report', 'cleanup')
} finally {
  if (existsSync(reports)) chmodSync(reports, 0o700)
}
simctl('uninstall', PHONE, APP)

// Keep the two trips separate from the map walk and its other ticket.
writeFileSync(page, offline)
const { edited, original } = await twoTrips()
writeFileSync(join(copy, 'public', 'walk-backup.zip'), original)
writeFileSync(join(copy, 'public', 'walk-edited.zip'), edited)
simctl('install', PHONE, copy)
await walk('19-restore-choices', 'restore')
await walk('20-after-restore', 'restored')
simctl('uninstall', PHONE, APP)

simctl('install', PHONE, copy)
await walk('21-both-trips', 'two-trips')
await walk('22-delete-one-trip', 'delete-one')
await walk('23-delete-all-trips', 'delete-all')
await walk('24-no-trips-after-a-restart', 'empty')
simctl('uninstall', PHONE, APP)
