/**
 * Asks each window of a virtual phone what a page sees there.
 * node tests/windows/run.ts <iphone|android>
 */
import { execFileSync } from 'node:child_process'
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { Asker, tableOf, type Facts } from './page.ts'

const OUT = 'windows'
const FIREFOX = 'org.mozilla.firefox'
const APP = 'dev.tetsuhiro.windows'
const udid = process.env['UDID'] ?? ''
const isPhone = process.argv[2] === 'iphone'
const run = (command: string, ...args: readonly string[]): Buffer =>
  execFileSync(command, args, { timeout: 120_000, maxBuffer: 64 * 1024 * 1024 })

/** A slow machine can answer too late, although the window still opens. */
function tryTo(command: string, ...args: readonly string[]): void {
  try {
    run(command, ...args)
  } catch (error) {
    console.log(String(error).split('\n')[0])
  }
}

function picture(name: string): void {
  const file = `${OUT}/${name}.png`
  if (isPhone) tryTo('xcrun', 'simctl', 'io', udid, 'screenshot', file)
  else writeFileSync(file, run('adb', 'exec-out', 'screencap', '-p'))
}

/** Taps away the welcome of Firefox and the questions of Android. */
async function leaveWelcome(): Promise<void> {
  const card = /^(Continue|Cancel|Not now|Skip|Don.t allow)$/i
  for (let turn = 0; turn < 12; turn++) {
    await wait(2500)
    const screen = run('adb', 'exec-out', 'uiautomator', 'dump', '/dev/tty')
    for (const [node] of screen.toString().matchAll(/<node [^>]*>/g)) {
      const names = [...node.matchAll(/ (?:text|content-desc)="([^"]+)"/g)]
      const box = /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(node)
      if (!box || !names.some(([, name]) => card.test(name))) continue
      const [left, top, right, bottom] = box.slice(1).map(Number)
      const point = [(left + right) / 2, (top + bottom) / 2].map(String)
      run('adb', 'shell', 'input', 'tap', ...point)
      break
    }
  }
}

const safari = (url: string) => tryTo('xcrun', 'simctl', 'openurl', udid, url)
const iosApp = (kind: string) => (url: string) =>
  tryTo(
    'xcrun',
    ...['simctl', 'launch', '--terminate-running-process'],
    ...[udid, APP, kind, url],
  )
const adbStart = (...args: readonly string[]) =>
  tryTo('adb', 'shell', `am start ${args.join(' ')}`)
const view = (url: string) => `-a android.intent.action.VIEW -d '${url}'`
const firefox = (url: string) => adbStart(view(url), '-p', FIREFOX)
/** This extra alone makes a browser show a Custom Tab. */
const customTab = (url: string) =>
  adbStart(
    view(url),
    '-p',
    FIREFOX,
    '--esn android.support.customtabs.extra.SESSION',
  )
const webView = (kind: string) => (url: string) =>
  adbStart('-S', '-n', `${APP}/.Main`, '--es', kind, `'${url}'`)

type Start = (url: string) => void
const windows: readonly (readonly [string, Start])[] = isPhone
  ? [
      ['Safari', safari],
      ['SFSafariViewController', iosApp('safari')],
      ['WKWebView', iosApp('web')],
      ['Safari-again', safari],
    ]
  : [
      ['Firefox', firefox],
      ['CustomTab', customTab],
      ['WebView', webView('plain')],
      ['WebView-with-storage', webView('storage')],
      ['Firefox-again', firefox],
    ]

mkdirSync(OUT, { recursive: true })
const asker = new Asker()
await asker.open()
if (!isPhone) {
  tryTo('adb', 'shell', `monkey -p ${FIREFOX} 1`)
  await leaveWelcome()
}
const all: Facts[] = []
for (const [name, start] of windows) {
  const isFirst = all.length === 0
  const ask = () =>
    asker
      .facts(name, start, isFirst ? '&save=1' : '')
      .catch(
        (error: unknown): Facts => ({ window: name, fault: String(error) }),
      )
  let facts = await ask()
  for (let turn = 2; turn <= 3 && facts['fault']; turn++) facts = await ask()
  // The other windows can only look for the value after the browser saved it.
  if (isFirst && facts['IndexedDB'] !== 'by the browser') {
    throw new Error(`The browser saved nothing: ${JSON.stringify(facts)}`)
  }
  all.push(facts)
  console.log(JSON.stringify(facts))
  await wait(4000)
  picture(name)
}
const table = tableOf(isPhone ? 'iPhone' : 'Android', all)
writeFileSync(`${OUT}/results.md`, table)
const summary = process.env['GITHUB_STEP_SUMMARY']
if (summary) appendFileSync(summary, table)
process.exit(all.some((facts) => facts['fault']) ? 1 : 0)
