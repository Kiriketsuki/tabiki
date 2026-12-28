/** The virtual iPhone of the tests. It needs a Mac with Xcode. */
import {
  execFileSync,
  spawn,
  type ChildProcessWithoutNullStreams,
} from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as wait } from 'node:timers/promises'
import config from '../../capacitor.config'

export const APP = config.appId ?? ''
export const PHONE =
  process.env['TABIKI_LINK_TEST'] === '1' ? 'TabikiLinks' : 'Tabiki'
const started = Date.now()
const OUT = 'app-check'
const LAST_LINES = 30
const COMMAND_LIMIT = 240_000
const BOOT_LIMIT = 900_000
const LIST_LIMIT = 120_000
const LOG_LIMIT = 120_000
const PAGE_LIMIT = 120_000
const MAX_OUTPUT = 200_000_000
const OPEN_LIMIT = 360_000

interface Simulators {
  readonly runtimes: ReadonlyArray<{
    readonly identifier: string
    readonly platform: string
    readonly isAvailable: boolean
    readonly supportedDeviceTypes: ReadonlyArray<{
      readonly identifier: string
      readonly name: string
    }>
  }>
}

/** The last lines of the app. They show what happened when a test fails. */
let lastLines: readonly string[] = []
process.on('exit', (code) => {
  if (code) console.log(['The last words of the app:', ...lastLines].join('\n'))
})

/**
 * Ends the test, because the virtual iPhone itself failed. `on-iphone.sh` reads the file
 * and gives the test one new phone.
 */
function endWithPhoneFault(words: string): never {
  mkdirSync(OUT, { recursive: true })
  writeFileSync(join(OUT, 'phone-ended'), words)
  console.error(words)
  // The link phone sends its entire log to the in-memory audit only.
  if (PHONE === 'Tabiki') keepSystemLog()
  process.exit(1)
}

const run = (args: readonly string[], timeout: number): string =>
  execFileSync('xcrun', ['simctl', ...args], {
    encoding: 'utf8',
    timeout,
    maxBuffer: MAX_OUTPUT,
  })

/** The app does not know why the system ended its browser, but the phone does. */
function keepSystemLog(): void {
  const isAboutUs = [
    'process == "App"',
    'process BEGINSWITH "com.apple.WebKit"',
    'eventMessage CONTAINS "com.apple.WebKit.WebContent"',
    `eventMessage CONTAINS "${APP}"`,
  ].join(' OR ')
  // Never collect an earlier walk, even if two simulators share a log.
  const seconds = Math.min(300, Math.floor((Date.now() - started) / 1000))
  if (seconds < 1) return
  const show = ['log', 'show', '--last', seconds + 's', '--style', 'compact']
  try {
    writeFileSync(
      join(OUT, 'phone-system.log'),
      run(['spawn', PHONE, ...show, '--predicate', isAboutUs], LOG_LIMIT),
    )
  } catch {
    console.error('The virtual iPhone gave no system log.')
  }
}

/** A command that never ends is a fault of the phone, and each other error is not. */
function runInTime(args: readonly string[], timeout: number): string {
  try {
    return run(args, timeout)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ETIMEDOUT') throw error
    return endWithPhoneFault(`The virtual iPhone did not answer: ${args[0]}.`)
  }
}

/** Runs one command of the virtual iPhone and gives its answer. */
export const simctl = (...args: readonly string[]): string =>
  runInTime(args, COMMAND_LIMIT)

/** Waits until the phone is ready. A new phone on an Intel Mac needs some minutes. */
export function switchOn(): void {
  const start = Date.now()
  runInTime(['bootstatus', PHONE, '-b'], BOOT_LIMIT)
  const seconds = Math.round((Date.now() - start) / 1000)
  console.log(`The virtual iPhone is on after ${seconds} s.`)
}

/** A foldable iPhone has two displays, and the pictures need exactly one. */
const PLAIN_IPHONE = /^iPhone \d+( Pro)?$/

const isIphone = ({ name }: { readonly name: string }) =>
  PLAIN_IPHONE.test(name)

/** The newest system of this Mac that has a plain iPhone. */
const newestSystem = ({ runtimes }: Simulators) =>
  runtimes
    .filter(({ platform, isAvailable }) => platform === 'iOS' && isAvailable)
    .findLast(({ supportedDeviceTypes }) => supportedDeviceTypes.some(isIphone))

const hasPhone = (): boolean => simctl('list', 'devices').includes(`${PHONE} (`)

/**
 * Makes the phone, if this Mac does not have it yet. A Mac that just started can need
 * some time until it knows its systems.
 */
export async function startPhone(): Promise<void> {
  if (hasPhone()) return
  const end = Date.now() + LIST_LIMIT
  for (;;) {
    const list = simctl('list', 'runtimes', '--json')
    const system = newestSystem(JSON.parse(list) as Simulators)
    const model = system?.supportedDeviceTypes.findLast(isIphone)
    if (system && model) {
      console.log(`${model.identifier} with ${system.identifier}`)
      simctl('create', PHONE, model.identifier, system.identifier)
      switchOn()
      return
    }
    if (Date.now() > end)
      throw new Error(`This Mac has no plain virtual iPhone, only: ${list}`)
    await wait(5000)
  }
}

/**
 * A slow phone can end its browser before the first page is there. The app then loads the
 * page again. If no page comes after that, the phone itself has a fault.
 */
function watchBrowser({ stdout, stderr }: ChildProcessWithoutNullStreams) {
  let isLoaded = false
  let hasEnded = false
  for (const input of [stdout, stderr]) {
    createInterface({ input }).on('line', (line) => {
      lastLines = [...lastLines, line.slice(0, 500)].slice(-LAST_LINES)
      isLoaded ||= line.includes('WebView loaded')
      if (isLoaded || hasEnded || !line.includes('The iPhone ended the page'))
        return
      hasEnded = true
      setTimeout(() => {
        if (!isLoaded)
          endWithPhoneFault(
            'The virtual iPhone ended its browser before the first page.',
          )
      }, PAGE_LIMIT).unref()
    })
  }
}

/** Opens the app. The new process gives the log of the app. */
export function launch(): ChildProcessWithoutNullStreams {
  const app = spawn('xcrun', [
    'simctl',
    'launch',
    '--console-pty',
    '--terminate-running-process',
    PHONE,
    APP,
  ])
  watchBrowser(app)
  return app
}

/** The number of the process of the app, or 0 while the app does not run. */
export function processOfApp(): number {
  try {
    const line = run(['spawn', PHONE, 'launchctl', 'list'], COMMAND_LIMIT)
      .split('\n')
      .find((text) => text.includes(`UIKitApplication:${APP}[`))
    return Number(/^\d+/.exec(line ?? '')?.[0] ?? 0)
  } catch {
    // A phone that still starts answers no question.
    return 0
  }
}

/**
 * Waits until the phone really opens the app, and gives the number of its process. A
 * phone needed more than two minutes for that after a restart. This is a fault of the
 * phone, so the time of the app begins only after it.
 */
export async function untilAppRuns(): Promise<number> {
  const end = Date.now() + OPEN_LIMIT
  for (;;) {
    const app = processOfApp()
    if (app > 0) return app
    if (Date.now() > end)
      endWithPhoneFault('The virtual iPhone did not open the app.')
    await wait(500)
  }
}
