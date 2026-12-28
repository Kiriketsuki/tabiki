/**
 * Opens the test app on a virtual iPhone and tests each store of the browser
 * inside it. Build the app first, then run on a Mac:
 * npx tsx tests/app/iphone.ts <folder of App.app>
 */
import {
  appendFileSync,
  cpSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import {
  APP,
  launch,
  PHONE,
  simctl,
  startPhone,
  switchOn,
  untilAppRuns,
} from './iphone-phone'

const OUT = 'app-check'
const [built] = process.argv.slice(2)
const RESULT = /STORES (\{.*\})/

interface Result {
  readonly run?: number
  readonly stores?: Readonly<Record<string, string>>
  readonly facts?: Readonly<Record<string, unknown>>
  readonly fault?: string
}

/**
 * Opens the app and reads its log until the line is there or the time ends. It
 * then takes a picture. The app stops together with the reader of its log.
 */
async function openApp(
  name: string,
  line: RegExp,
  limit: number,
): Promise<string> {
  const app = launch()
  let log = ''
  app.stdout.on('data', (part: Buffer) => (log += part.toString()))
  app.stderr.on('data', (part: Buffer) => (log += part.toString()))
  await untilAppRuns()
  const end = Date.now() + limit
  while (Date.now() < end && !line.test(log)) await wait(500)
  await wait(1000)
  simctl('io', PHONE, 'screenshot', join(OUT, `${name}.png`))
  writeFileSync(join(OUT, `${name}.log`), log)
  app.kill()
  await wait(2000)
  return log
}

async function testStores(name: string): Promise<Result> {
  const log = await openApp(name, RESULT, 300_000)
  const [, text] = RESULT.exec(log) ?? []
  if (!text) throw new Error(`The app started and gave no result: "${name}".`)
  const result = JSON.parse(text) as Result
  console.log(name, JSON.stringify(result, null, 2))
  return result
}

function report(results: Readonly<Record<string, Result>>): void {
  const names = Object.keys(Object.values(results)[0]?.stores ?? {})
  const lines = [
    '## Stores of the browser inside the iPhone app',
    '',
    `| Store | ${Object.keys(results).join(' | ')} |`,
    `| --- |${' --- |'.repeat(Object.keys(results).length)}`,
    ...names.map(
      (name) =>
        `| ${name} | ${Object.values(results)
          .map(({ stores }) => stores?.[name] ?? '')
          .join(' | ')} |`,
    ),
    '',
    '```json',
    JSON.stringify(Object.values(results).at(-1)?.facts, null, 2),
    '```',
    '',
  ].join('\n')
  writeFileSync(join(OUT, 'stores.md'), lines)
  const summary = process.env['GITHUB_STEP_SUMMARY']
  if (summary) appendFileSync(summary, lines)
}

/**
 * Opens the app with the colours that a person chose in Settings, on a phone with the
 * other colours. The picture shows if the clock is readable. The app starts with an
 * extra file, because its rules allow no script inside the page.
 */
async function openWithChoice(theme: 'dark' | 'light'): Promise<void> {
  const copy = join(OUT, `Choice-${theme}.app`)
  cpSync(built, copy, { recursive: true })
  const page = join(copy, 'public', 'index.html')
  const boot = /<script\s+src="\/boot\.js">/
  const text = readFileSync(page, 'utf8')
  if (!boot.test(text)) throw new Error('The page does not load boot.js.')
  const choice = '<script src="/choice.js"></script>'
  writeFileSync(page, text.replace(boot, `${choice}$&`))
  writeFileSync(
    join(copy, 'public', 'choice.js'),
    `localStorage.setItem('trkip:theme', '${theme}')
    // Measure the app in this test copy only.
    const readSize = setInterval(() => {
      const page = document.querySelector('.paper-page')
      const bar = document.querySelector('.paper-bar')
      if (!page || !bar) return
      clearInterval(readSize)
      document.fonts.ready.then(() => requestAnimationFrame(() => {
        const size = parseFloat(getComputedStyle(page).fontSize)
        // Only the Add button is on the bar. Its choices wait in a closed menu.
        const buttons = [...bar.querySelectorAll(':scope > a, :scope > button, .radial-fab > button')]
        const fits = buttons.length >= 3 && buttons.every(button => {
          const box = button.getBoundingClientRect()
          const middle = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
          return button.contains(middle) && box.left >= 0 &&
            box.right <= innerWidth + 1 && box.bottom <= innerHeight + 1
        })
        console.log('PAPER TEXT ' + JSON.stringify({ size, fits }))
      }))
    }, 250)`,
  )
  const phoneColours = theme === 'dark' ? 'light' : 'dark'
  simctl('ui', PHONE, 'appearance', phoneColours)
  simctl('uninstall', PHONE, APP)
  simctl('install', PHONE, copy)
  const words = /PAPER TEXT (\{.*\})/
  const normal = await openApp(
    `5-${theme}-on-a-${phoneColours}-phone`,
    words,
    90_000,
  )
  if (theme !== 'light') return
  const read = (log: string) => {
    const text = words.exec(log)?.[1]
    if (!text) throw new Error('The iPhone did not give the size of the text.')
    return JSON.parse(text) as { size: number; fits: boolean }
  }
  simctl('ui', PHONE, 'content_size', 'accessibility-extra-extra-extra-large')
  try {
    const large = read(await openApp('6-largest-text', words, 60_000))
    const usual = read(normal)
    console.log('Text size and bottom bar', { usual, large })
    if (large.size < 2 * usual.size || !large.fits || !usual.fits)
      throw new Error('The text must grow and the bottom bar must still fit.')
  } finally {
    simctl('ui', PHONE, 'content_size', 'large')
  }
}

if (!built) throw new Error('Name the folder of the built App.app.')
mkdirSync(OUT, { recursive: true })
await startPhone()

// The same shell, with the test page in the place of Tabiki.
const probe = join(OUT, 'Stores.app')
cpSync(built, probe, { recursive: true })
cpSync('tests/app/stores', join(probe, 'public'), { recursive: true })
simctl('install', PHONE, probe)
const first = await testStores('1-first-start')
const second = await testStores('2-second-start')
simctl('shutdown', PHONE)
switchOn()
const third = await testStores('3-after-a-restart-of-the-phone')
report({
  'First start': first,
  'Second start': second,
  'After a restart of the phone': third,
})

simctl('uninstall', PHONE, APP)
simctl('install', PHONE, built)
await openApp('4-tabiki', /never/, 15_000)

await openWithChoice('dark')
await openWithChoice('light')
simctl('ui', PHONE, 'appearance', 'light')
simctl('uninstall', PHONE, APP)
