import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import type { Page } from './page.ts'
import type { Site } from './site.ts'
import type { Facts } from './walk.ts'
import { WebDriver, type Browser } from './webdriver.ts'

const DRIVER_PORT = 4444
const DRIVER_START_LIMIT = 20_000
const FIREFOX = 'org.mozilla.firefox'
/** The emulator sometimes never answers, and the run must still end. */
const COMMAND_LIMIT = 20_000
const PICTURE_TRIES = 3
const WELCOME_LIMIT = 90_000
const BIG_ANSWER = 64 * 1024 * 1024

/** The folder for the pictures and the results. */
export const OUT = process.env['PHONE_CHECK_OUT'] ?? 'phone-check'
export const pictureFile = (name: string) => `${OUT}/${name}.png`

export interface Phone {
  readonly name: string
  readonly site: Site
  start(): Promise<Browser>
  /** Stops the browser completely and starts it as a person does. */
  restart(): Promise<Browser>
  stop(): void
  /** Takes a picture of the whole screen. */
  picture(name: string): void
  cutSignal(): Promise<void>
  restoreSignal(): Promise<void>
  /** Lets the browser keep the data, if it asks. */
  allowData(): Promise<Facts>
  /** Opens the menu of the browser and looks for the way to the home screen. */
  showMenu(): Promise<Facts>
  /** Follows the backup to its end, after the tap on "Back up everything". */
  takeBackup(page: Page): Promise<Facts>
}

export const shell = (command: string, ...args: readonly string[]): Buffer =>
  execFileSync(command, args, {
    maxBuffer: BIG_ANSWER,
    timeout: COMMAND_LIMIT,
  })

async function startDriver(
  command: string,
  args: readonly string[],
  capabilities: Readonly<Record<string, unknown>>,
): Promise<[ChildProcess, WebDriver]> {
  const process = spawn(command, args, { stdio: 'inherit' })
  try {
    return [process, await connect(capabilities)]
  } catch (error) {
    process.kill()
    throw error
  }
}

async function connect(
  capabilities: Readonly<Record<string, unknown>>,
): Promise<WebDriver> {
  const address = `http://127.0.0.1:${DRIVER_PORT}`
  const end = Date.now() + DRIVER_START_LIMIT
  while (Date.now() < end) {
    const isUp = await fetch(`${address}/status`).then(
      () => true,
      () => false,
    )
    if (isUp) return WebDriver.start(address, capabilities)
    await wait(250)
  }
  throw new Error('The driver of the browser does not answer.')
}

/** Firefox for Android in an emulator. */
export class AndroidPhone implements Phone {
  readonly name: string = 'Firefox on Android'
  readonly site: Site
  #driver?: ChildProcess

  constructor(site: Site) {
    this.site = site
  }

  async start(): Promise<Browser> {
    const [process, page] = await startDriver(
      'geckodriver',
      ['--port', String(DRIVER_PORT)],
      {
        browserName: 'firefox',
        // The clock of a step must not wait for the last picture of the page.
        pageLoadStrategy: 'eager',
        'moz:firefoxOptions': { androidPackage: FIREFOX },
      },
    )
    this.#driver = process
    await this.#leaveWelcome()
    return page
  }

  /** A new Firefox shows its welcome cards on top of the first page. */
  async #leaveWelcome(): Promise<void> {
    const end = Date.now() + WELCOME_LIMIT
    for (let quiet = 0; quiet < 3; ) {
      if (Date.now() > end) throw new Error('The welcome of Firefox stays.')
      await wait(1500)
      const isCard = await this.tapOnScreen(/^(Continue|Cancel|Not now|Skip)$/i)
      quiet = isCard ? 0 : quiet + 1
    }
  }

  async restart(): Promise<Browser> {
    this.kill()
    shell('adb', 'shell', 'am', 'force-stop', FIREFOX)
    await wait(2000)
    const view = '-a android.intent.action.VIEW'
    const page = `-d ${this.site.address}/`
    const app = `-n ${FIREFOX}/org.mozilla.fenix.IntentReceiverActivity`
    shell('adb', 'shell', `am start ${view} ${page} ${app}`)
    await wait(12_000)
    // Firefox started without the driver, so the driver only connects to it.
    shell('adb', 'forward', 'tcp:2828', 'tcp:2829')
    const port = ['--port', String(DRIVER_PORT + 1)]
    const args = [...port, '--connect-existing', '--marionette-port', '2828']
    this.#driver = spawn('geckodriver', args, { stdio: 'inherit' })
    await wait(3000)
    const driver = await WebDriver.start(
      `http://127.0.0.1:${DRIVER_PORT + 1}`,
      {},
    )
    await this.#showTabiki(driver)
    return driver
  }

  async #showTabiki(driver: WebDriver): Promise<void> {
    for (const handle of await driver.windows()) {
      await driver.show(handle)
      const { address, isVisible } = await driver.run(() => ({
        address: location.href,
        isVisible: document.visibilityState === 'visible',
      }))
      if (isVisible && address.startsWith(this.site.address)) return
    }
    throw new Error('No window shows Tabiki.')
  }

  /**
   * Leaves the profile of Firefox on the phone. A normal end of the driver
   * deletes it, and the trip with it.
   */
  kill(): void {
    this.#driver?.kill('SIGKILL')
  }

  stop(): void {
    this.#driver?.kill()
  }

  picture(name: string): void {
    for (let turn = 1; turn <= PICTURE_TRIES; turn++) {
      try {
        const image = shell('adb', 'exec-out', 'screencap', '-p')
        writeFileSync(pictureFile(name), image)
        return
      } catch (error) {
        console.log(`Picture ${name}, try ${turn}: ${String(error)}`)
        // This command needs no screen. It fails when the whole phone is frozen.
        shell('adb', 'shell', 'echo', 'The phone still answers.')
      }
    }
    throw new Error('The virtual phone gives no picture. Start the run again.')
  }

  async cutSignal(): Promise<void> {
    this.site.close()
    await this.#flightMode('enable')
  }

  async restoreSignal(): Promise<void> {
    await this.site.open()
    await this.#flightMode('disable')
  }

  async #flightMode(state: 'enable' | 'disable'): Promise<void> {
    shell('adb', 'shell', 'cmd', 'connectivity', 'airplane-mode', state)
    await wait(4000)
  }

  async allowData(): Promise<Facts> {
    const question = this.textsOnScreen()
    const isAsked = /store data/.test(question)
    if (isAsked) {
      this.picture('data-question')
      await this.tapOnScreen(/^Allow$/)
    }
    return { 'the browser asks': isAsked }
  }

  async takeBackup(page: Page): Promise<Facts> {
    await page.see({ css: '#backup-title ~ [role=status]' })
    const [result, fault] = await page.driver.run(() =>
      ['status', 'alert'].map(
        (role) =>
          document.querySelector(`#backup-title ~ [role=${role}]`)
            ?.textContent ?? '',
      ),
    )
    // The app still saves the file when it cannot copy a trip or a ticket.
    if (fault) throw new Error(`The backup is not complete: ${fault}`)
    return {
      result,
      files: await this.#downloads(),
    }
  }

  /** Firefox asks before each download and then needs a moment for the file. */
  async #downloads(): Promise<string> {
    this.picture('backup-question')
    await this.tapOnScreen(/^Download$/)
    for (let turn = 0; turn < 10; turn++) {
      const files = shell('adb', 'shell', 'ls', '-s', '/sdcard/Download')
      if (files.includes('.zip')) return files.toString().trim()
      await wait(1000)
    }
    throw new Error('The download folder of the phone has no ZIP file.')
  }

  async showMenu(): Promise<Facts> {
    // After the first download, Android asks if Firefox can send notices.
    await this.tapOnScreen(/^Don.t allow$/i)
    const isOpen = await this.tapOnScreen(/^(Menu|More options)/)
    if (!isOpen) throw new Error(`No menu button: ${this.textsOnScreen()}`)
    this.picture('menu-1')
    const first = this.textsOnScreen()
    const hasMore = await this.tapOnScreen(/^More\b/)
    this.picture('menu-2')
    const second = hasMore ? this.textsOnScreen() : ''
    shell('adb', 'shell', 'input', 'keyevent', 'KEYCODE_BACK')
    return { menu: first, 'menu after "More"': second }
  }

  #nodes(): { readonly names: string[]; readonly node: string }[] {
    const screen = shell(
      'adb',
      'exec-out',
      'uiautomator',
      'dump',
      '/dev/tty',
    ).toString()
    if (!screen.includes('<hierarchy')) {
      throw new Error(`Android does not read its screen: ${screen}`)
    }
    return [...screen.matchAll(/<node [^>]*>/g)].map(([node]) => ({
      node,
      names: [...node.matchAll(/ (?:text|content-desc)="([^"]+)"/g)].map(
        ([, name]) => name,
      ),
    }))
  }

  textsOnScreen(): string {
    return [...new Set(this.#nodes().flatMap(({ names }) => names))].join(' / ')
  }

  /** Taps on a control of the browser or of Android, which no page can reach. */
  async tapOnScreen(name: RegExp): Promise<boolean> {
    for (const { node, names } of this.#nodes()) {
      const box = /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(node)
      if (!box || !names.some((text) => name.test(text))) continue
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
