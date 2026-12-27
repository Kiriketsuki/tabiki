/**
 * Opens the test app on a virtual iPhone and tests each store of the browser
 * inside it. Build the app first, then run on a Mac:
 * npx tsx tests/app/iphone.ts <folder of App.app>
 */
import { execFileSync, spawn } from 'node:child_process'
import { appendFileSync, cpSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import config from '../../capacitor.config'

const APP = config.appId ?? ''
const OUT = 'app-check'
const [built] = process.argv.slice(2)
const PHONE = 'Tabiki'
const LIST_LIMIT = 120_000
const RESULT = /STORES (\{.*\})/

interface Result {
  readonly run?: number
  readonly stores?: Readonly<Record<string, string>>
  readonly facts?: Readonly<Record<string, unknown>>
  readonly fault?: string
}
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

const simctl = (...args: readonly string[]): string =>
  execFileSync('xcrun', ['simctl', ...args], {
    encoding: 'utf8',
    timeout: 240_000,
  })

/** A foldable iPhone has two displays, and the pictures need exactly one. */
const PLAIN_IPHONE = /^iPhone \d+( Pro)?$/

const isIphone = ({ name }: { readonly name: string }) =>
  PLAIN_IPHONE.test(name)

/** The newest system of this Mac that has a plain iPhone. */
const newestSystem = ({ runtimes }: Simulators) =>
  runtimes
    .filter(({ platform, isAvailable }) => platform === 'iOS' && isAvailable)
    .findLast(({ supportedDeviceTypes }) => supportedDeviceTypes.some(isIphone))

/** A Mac that just started can need some time until it knows its systems. */
async function startPhone(): Promise<void> {
  const end = Date.now() + LIST_LIMIT
  for (;;) {
    const list = simctl('list', 'runtimes', '--json')
    const system = newestSystem(JSON.parse(list) as Simulators)
    const model = system?.supportedDeviceTypes.findLast(isIphone)
    if (system && model) {
      console.log(`${model.identifier} with ${system.identifier}`)
      simctl('create', PHONE, model.identifier, system.identifier)
      simctl('bootstatus', PHONE, '-b')
      return
    }
    if (Date.now() > end)
      throw new Error(`This Mac has no plain virtual iPhone, only: ${list}`)
    await wait(5000)
  }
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
  const app = spawn('xcrun', [
    'simctl',
    'launch',
    '--console-pty',
    '--terminate-running-process',
    PHONE,
    APP,
  ])
  let log = ''
  app.stdout.on('data', (part: Buffer) => (log += part.toString()))
  app.stderr.on('data', (part: Buffer) => (log += part.toString()))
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
  const log = await openApp(name, RESULT, 120_000)
  const [, text] = RESULT.exec(log) ?? []
  if (!text) throw new Error(`No result in the log of "${name}".`)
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
simctl('bootstatus', PHONE, '-b')
const third = await testStores('3-after-a-restart-of-the-phone')
report({
  'First start': first,
  'Second start': second,
  'After a restart of the phone': third,
})

simctl('uninstall', PHONE, APP)
simctl('install', PHONE, built)
await openApp('4-tabiki', /never/, 15_000)
