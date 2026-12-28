/** The virtual iPhone of the tests. It needs a Mac with Xcode. */
import {
  execFileSync,
  spawn,
  type ChildProcessWithoutNullStreams,
} from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import config from '../../capacitor.config'

export const APP = config.appId ?? ''
export const PHONE = 'Tabiki'
const COMMAND_LIMIT = 240_000
const BOOT_LIMIT = 900_000
const LIST_LIMIT = 120_000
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

const run = (args: readonly string[], timeout: number): string =>
  execFileSync('xcrun', ['simctl', ...args], { encoding: 'utf8', timeout })

/** Runs one command of the virtual iPhone and gives its answer. */
export const simctl = (...args: readonly string[]): string =>
  run(args, COMMAND_LIMIT)

/** Waits until the phone is ready. A new phone on an Intel Mac needs some minutes. */
export const switchOn = (): string =>
  run(['bootstatus', PHONE, '-b'], BOOT_LIMIT)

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
export async function startPhone(): Promise<void> {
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

/** Opens the app. The new process gives the log of the app. */
export const launch = (): ChildProcessWithoutNullStreams =>
  spawn('xcrun', [
    'simctl',
    'launch',
    '--console-pty',
    '--terminate-running-process',
    PHONE,
    APP,
  ])

/** The number of the process of the app, or 0 while the app does not run. */
export function processOfApp(): number {
  try {
    const line = simctl('spawn', PHONE, 'launchctl', 'list')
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
      throw new Error('The phone itself did not open the app.')
    await wait(500)
  }
}
