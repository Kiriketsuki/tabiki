/** The virtual iPhone of the tests. It needs a Mac with Xcode. */
import {
  execFileSync,
  spawn,
  type ChildProcessWithoutNullStreams,
} from 'node:child_process'
import config from '../../capacitor.config'

export const APP = config.appId ?? ''
export const PHONE = 'Tabiki'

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

/** Runs one command of the virtual iPhone and gives its answer. */
export const simctl = (...args: readonly string[]): string =>
  execFileSync('xcrun', ['simctl', ...args], {
    encoding: 'utf8',
    timeout: 240_000,
  })

/** A foldable iPhone has two displays, and the pictures need exactly one. */
const PLAIN_IPHONE = /^iPhone \d+( Pro)?$/

/** Makes a new iPhone with the newest system of this Mac. */
export function startPhone(): void {
  const { runtimes } = JSON.parse(
    simctl('list', 'runtimes', '--json'),
  ) as Simulators
  const system = runtimes
    .filter(({ platform, isAvailable }) => platform === 'iOS' && isAvailable)
    .at(-1)
  const model = system?.supportedDeviceTypes
    .filter(({ name }) => PLAIN_IPHONE.test(name))
    .at(-1)
  if (!system || !model) throw new Error('This Mac has no virtual iPhone.')
  console.log(`${model.identifier} with ${system.identifier}`)
  simctl('create', PHONE, model.identifier, system.identifier)
  simctl('bootstatus', PHONE, '-b')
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
