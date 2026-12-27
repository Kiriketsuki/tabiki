import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import type { Page } from './page.ts'
import type { Facts } from './walk.ts'
import { WebDriver } from './webdriver.ts'

const DRIVER_PORT = 4444
const DRIVER_START_LIMIT = 20_000
const FIREFOX = 'org.mozilla.firefox'
const BIG_ANSWER = 64 * 1024 * 1024

export interface Phone {
  readonly name: string
  readonly site: string
  start(): Promise<WebDriver>
  stop(): void
  picture(file: string): void
  cutSignal(): Promise<void>
  restoreSignal(): Promise<void>
  /** Answers the question of the browser about the data, if it asks one. */
  allowData(): Promise<Facts>
  /** Follows the backup to its end, after the tap on "Back up everything". */
  takeBackup(page: Page): Promise<Facts>
}

const shell = (command: string, ...args: readonly string[]): Buffer =>
  execFileSync(command, args, { maxBuffer: BIG_ANSWER })

async function startDriver(
  command: string,
  args: readonly string[],
  capabilities: Readonly<Record<string, unknown>>,
): Promise<[ChildProcess, WebDriver]> {
  const process = spawn(command, args, { stdio: 'inherit' })
  const address = `http://127.0.0.1:${DRIVER_PORT}`
  const end = Date.now() + DRIVER_START_LIMIT
  while (Date.now() < end) {
    const isUp = await fetch(`${address}/status`).then(
      () => true,
      () => false,
    )
    if (isUp) return [process, await WebDriver.start(address, capabilities)]
    await wait(250)
  }
  throw new Error(`${command} does not answer.`)
}

/** Firefox for Android in an emulator. */
export class AndroidPhone implements Phone {
  readonly name = 'Firefox on Android'
  readonly site: string
  #driver?: ChildProcess

  constructor(site: string) {
    this.site = site
  }

  async start(): Promise<WebDriver> {
    const [process, page] = await startDriver(
      'geckodriver',
      ['--port', String(DRIVER_PORT)],
      {
        browserName: 'firefox',
        'moz:firefoxOptions': { androidPackage: FIREFOX },
      },
    )
    this.#driver = process
    await this.#leaveWelcome()
    return page
  }

  /** A new Firefox shows its welcome cards on top of the first page. */
  async #leaveWelcome(): Promise<void> {
    for (let card = 0; card < 6; card++) {
      await wait(1500)
      if (!(await this.#tapOnScreen(/^(Continue|Not now|Skip)$/i))) return
    }
    throw new Error('The welcome cards of Firefox do not end.')
  }

  stop(): void {
    this.#driver?.kill()
  }

  picture(file: string): void {
    writeFileSync(file, shell('adb', 'exec-out', 'screencap', '-p'))
  }

  async cutSignal(): Promise<void> {
    await this.#flightMode('enable')
  }

  async restoreSignal(): Promise<void> {
    await this.#flightMode('disable')
  }

  async #flightMode(state: 'enable' | 'disable'): Promise<void> {
    shell('adb', 'shell', 'cmd', 'connectivity', 'airplane-mode', state)
    await wait(4000)
  }

  async allowData(): Promise<Facts> {
    const isAsked = await this.#tapOnScreen(/^Allow$/)
    return { 'the browser asks': isAsked }
  }

  async takeBackup(page: Page): Promise<Facts> {
    await page.see({ css: '#backup-title ~ [role=status]' })
    return {
      result: await page.driver.run(
        () =>
          document.querySelector('#backup-title ~ [role=status]')
            ?.textContent ?? '',
      ),
      files: shell('adb', 'shell', 'ls', '-l', '/sdcard/Download').toString(),
    }
  }

  /** Taps on a control of the browser or of Android, which no page can reach. */
  async #tapOnScreen(name: RegExp): Promise<boolean> {
    const screen = shell(
      'adb',
      'exec-out',
      'uiautomator',
      'dump',
      '/dev/tty',
    ).toString()
    for (const [node] of screen.matchAll(/<node [^>]*>/g)) {
      const names = [...node.matchAll(/(?:text|content-desc)="([^"]*)"/g)]
      const box = /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(node)
      if (!box || !names.some(([, text]) => name.test(text))) continue
      const [left, top, right, bottom] = box.slice(1).map(Number)
      shell(
        'adb',
        'shell',
        'input',
        'tap',
        String((left + right) / 2),
        String((top + bottom) / 2),
      )
      await wait(1500)
      return true
    }
    return false
  }
}

/** Safari in the simulator of Xcode. */
export class IPhone implements Phone {
  readonly name = 'Safari on iPhone'
  readonly site: string
  readonly #id: string
  #driver?: ChildProcess

  constructor(site: string, id: string) {
    this.site = site
    this.#id = id
  }

  async start(): Promise<WebDriver> {
    const [process, page] = await startDriver(
      'safaridriver',
      ['-p', String(DRIVER_PORT)],
      {
        browserName: 'safari',
        platformName: 'iOS',
        'safari:useSimulator': true,
        'safari:deviceUDID': this.#id,
      },
    )
    this.#driver = process
    return page
  }

  stop(): void {
    this.#driver?.kill()
  }

  picture(file: string): void {
    shell('xcrun', 'simctl', 'io', this.#id, 'screenshot', file)
  }

  async cutSignal(): Promise<void> {
    await wait(0)
  }

  async restoreSignal(): Promise<void> {
    await wait(0)
  }

  allowData(): Promise<Facts> {
    return Promise.resolve({ 'the browser asks': false })
  }

  async takeBackup(page: Page): Promise<Facts> {
    await page.see({ css: '#backup-title ~ [role=status]' })
    return {}
  }
}
