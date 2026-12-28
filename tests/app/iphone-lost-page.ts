/**
 * Ends the part of the app that draws the page, as an iPhone does when it needs the
 * memory. The page must come back where the person was:
 * npx tsx tests/app/iphone-lost-page.ts <folder of App.app>
 */
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import {
  setImmediate as nextMoment,
  setTimeout as wait,
} from 'node:timers/promises'
import { sampleDevice } from '../helpers/backup-device'
import { APP, launch, PHONE, simctl, startPhone } from './iphone-phone'

const OUT = 'app-check'
const LINE_LIMIT = 240_000
/** The app counts the lost pages of the last minute. */
const OVER_A_MINUTE = 65_000
const TODAY = '/trips/portugal-sample/today'
const [built] = process.argv.slice(2)
if (!built) throw new Error('Name the folder of the built App.app.')

/**
 * Nobody can tap on a virtual iPhone from here. So this script walks inside the page and
 * says each second where it is.
 */
const WALK = `
const walked = 'test:walked'
const step = Number(localStorage.getItem(walked) ?? 0)
localStorage.setItem(walked, String(step + 1))
setInterval(() => {
  const words = document.body.innerText
  const isOpen = document.querySelector('.tab-action') !== null
  if (isOpen) console.log('PLACE ' + location.pathname +
    (words.includes('Words that you did not save are gone') ? ' LOST' : ' FINE'))
}, 1000)
if (step === 0) setTimeout(() => location.assign('${TODAY}'), 10000)
// The third page leaves the note that a form leaves while it holds words.
if (step === 2) setTimeout(() => {
  localStorage.setItem('tabiki:unsaved-words', '1')
  console.log('NOTE IS THERE')
}, ${OVER_A_MINUTE})
`

const copy = join(OUT, 'Lost.app')
mkdirSync(OUT, { recursive: true })
cpSync(built, copy, { recursive: true })
const index = join(copy, 'public', 'index.html')
const boot = /<script\s+src="\/boot\.js">/
const text = readFileSync(index, 'utf8')
if (!boot.test(text)) throw new Error('The page does not load boot.js.')
writeFileSync(index, text.replace(boot, '<script src="/walk.js"></script>$&'))
writeFileSync(join(copy, 'public', 'walk.js'), WALK)

await startPhone()
simctl('uninstall', PHONE, APP)
simctl('install', PHONE, copy)
const home = join(
  simctl('get_app_container', PHONE, APP, 'data').trim(),
  'Library/Application Support',
)
const trips = join(mkdtempSync(join(tmpdir(), 'tabiki-')), 'copy.db')
const { sql } = await sampleDevice({ path: trips })
sql.close()
mkdirSync(join(home, 'database'), { recursive: true })
copyFileSync(trips, join(home, 'database/tabiki.db'))
// Trips without this mark came from a copy at Apple, and the app would say so.
writeFileSync(join(home, 'this-phone'), '')

let lines: string[] = []

/** Opens the app and keeps its log. */
function open() {
  lines = []
  const app = launch()
  createInterface({ input: app.stdout }).on('line', (line) => lines.push(line))
  return app
}

/** Waits for a line that comes after this moment. */
async function until(words: RegExp): Promise<string> {
  const start = lines.length
  const end = Date.now() + LINE_LIMIT
  for (;;) {
    const line = lines.slice(start).find((one) => words.test(one))
    if (line) return line
    if (Date.now() > end)
      throw new Error(`The app did not say: ${String(words)}`)
    await wait(200)
  }
}

/** The page draws in a process of its own. On a virtual iPhone, the Mac can end it. */
function endPage(): boolean {
  try {
    execFileSync('pkill', ['-9', '-f', 'com.apple.WebKit.WebContent'])
    return true
  } catch {
    // Without such a process, the command fails.
    return false
  }
}

const picture = (name: string) =>
  simctl('io', PHONE, 'screenshot', join(OUT, `${name}.png`))

async function losePage(count: number, place: RegExp): Promise<void> {
  const [lost, back] = [
    until(new RegExp(`The iPhone ended the page, loss ${count} `)),
    until(place),
  ]
  if (!endPage()) throw new Error('No page was open.')
  await lost
  await back
}

const app = open()
await until(new RegExp(`PLACE ${TODAY} FINE`))
endPage()
await until(/The iPhone ended the page, loss 1 /)
await until(new RegExp(`PLACE ${TODAY} FINE`))
picture('10-today-is-back')
console.log('OK  Today comes back when the iPhone ends the page')

await until(/NOTE IS THERE/)
await losePage(1, new RegExp(`PLACE ${TODAY} LOST`))
picture('11-words-are-gone')
console.log('OK  The app says that unsaved words are gone')

endPage()
await until(/loss 2 within a minute/)
await until(/PLACE \/ /)
console.log('OK  The first page comes when the page goes two times in a minute')

endPage()
await until(/loss 3 within a minute/)
await wait(2000)
picture('12-no-page')
console.log('OK  After the third time, the app loads no page any more')
app.kill()
await wait(2000)

const again = open()
while (!lines.some((line) => line.includes('Loading app at')))
  await nextMoment()
while (!endPage()) await nextMoment()
await until(/PLACE /)
const isEarly = !lines
  .slice(
    0,
    lines.findIndex((line) => line.includes('ended the page')),
  )
  .some((line) => line.includes('WebView loaded'))
console.log(`The page ended before it was open: ${isEarly}`)
console.log('OK  The app opens when the iPhone ends the page at the start')
again.kill()
simctl('uninstall', PHONE, APP)
