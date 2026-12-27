import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { lookup } from 'node:dns/promises'
import { writeFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import type { Page } from './page.ts'
import type { Site } from './site.ts'
import type { Facts } from './walk.ts'
import { WebDriver } from './webdriver.ts'

const DRIVER_PORT = 4444
const DRIVER_START_LIMIT = 20_000
const FIREFOX = 'org.mozilla.firefox'
const MAP_HOSTS = ['tiles.openfreemap.org']
/** A broken emulator answers never, and the run must still end. */
const COMMAND_LIMIT = 60_000
const BIG_ANSWER = 64 * 1024 * 1024

/** The folder for the pictures and the results. */
export const OUT = process.env['PHONE_CHECK_OUT'] ?? 'phone-check'
const pictureFile = (name: string) => `${OUT}/${name}.png`

export interface Phone {
  readonly name: string
  readonly site: Site
  start(): Promise<WebDriver>
  stop(): void
  /** Takes a picture of the whole screen. */
  picture(name: string): void
  cutSignal(): Promise<void>
  restoreSignal(): Promise<void>
  /** Answers the question of the browser about the data, if it asks one. */
  allowData(): Promise<Facts>
  /** Opens the menu of the browser and looks for the way to the home screen. */
  showMenu(): Promise<Facts>
  /** Follows the backup to its end, after the tap on "Back up everything". */
  takeBackup(page: Page): Promise<Facts>
}

const shell = (command: string, ...args: readonly string[]): Buffer =>
  execFileSync(command, args, {
    maxBuffer: BIG_ANSWER,
    timeout: COMMAND_LIMIT,
  })

function onSimulator(script: string): string {
  const text = `tell application "System Events" to tell process "Simulator"
    ${script}
  end tell`
  return execFileSync('osascript', ['-e', text], { timeout: 90_000 })
    .toString()
    .trim()
}

const shellWithInput = (
  input: string,
  command: string,
  ...args: readonly string[]
): Buffer => execFileSync(command, args, { input })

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
  readonly site: Site
  #driver?: ChildProcess

  constructor(site: Site) {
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
      if (!(await this.#tapOnScreen(/^(Continue|Cancel|Not now|Skip)$/i)))
        return
    }
    throw new Error('The welcome cards of Firefox do not end.')
  }

  stop(): void {
    this.#driver?.kill()
  }

  picture(name: string): void {
    writeFileSync(
      pictureFile(name),
      shell('adb', 'exec-out', 'screencap', '-p'),
    )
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
      files: await this.#downloads(),
    }
  }

  /** Firefox asks before each download and then needs a moment for the file. */
  async #downloads(): Promise<string> {
    this.picture('backup-question')
    await this.#tapOnScreen(/^Download$/)
    // The first download asks for the right to send notices.
    await this.#tapOnScreen(/^Don.t allow$/)
    for (let turn = 0; turn < 10; turn++) {
      const files = shell('adb', 'shell', 'ls', '-s', '/sdcard/Download')
      if (files.includes('.zip')) return files.toString().trim()
      await wait(1000)
    }
    throw new Error('The download folder of the phone has no ZIP file.')
  }

  async showMenu(): Promise<Facts> {
    const isOpen = await this.#tapOnScreen(/^(Menu|More options)/)
    if (!isOpen) throw new Error(`No menu button: ${this.#textsOnScreen()}`)
    this.picture('menu-1')
    const first = this.#textsOnScreen()
    const hasMore = await this.#tapOnScreen(/^More\b/)
    this.picture('menu-2')
    const second = hasMore ? this.#textsOnScreen() : ''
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
    return [...screen.matchAll(/<node [^>]*>/g)].map(([node]) => ({
      node,
      names: [...node.matchAll(/ (?:text|content-desc)="([^"]+)"/g)].map(
        ([, name]) => name,
      ),
    }))
  }

  #textsOnScreen(): string {
    return [...new Set(this.#nodes().flatMap(({ names }) => names))].join(' / ')
  }

  /** Taps on a control of the browser or of Android, which no page can reach. */
  async #tapOnScreen(name: RegExp): Promise<boolean> {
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

/** Safari in the simulator of Xcode. */
export class IPhone implements Phone {
  readonly name = 'Safari on iPhone'
  readonly site: Site
  readonly #id: string
  #driver?: ChildProcess

  constructor(site: Site, id: string) {
    this.site = site
    this.#id = id
  }

  async start(): Promise<WebDriver> {
    // A tip of iOS lies on top of the page and takes the taps.
    for (const domain of ['com.apple.mobilesafari', '-g']) {
      const setting = 'com.apple.TipKit.HideAllTips'
      this.#simctl(
        'spawn',
        'defaults',
        'write',
        domain,
        setting,
        '-bool',
        'YES',
      )
    }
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

  picture(name: string): void {
    shell('xcrun', 'simctl', 'io', this.#id, 'screenshot', pictureFile(name))
  }

  /**
   * The simulator uses the network of the Mac and has no flight mode. The Mac
   * refuses each connection to these hosts, and the run itself stays online.
   */
  async cutSignal(): Promise<void> {
    this.site.close()
    const hosts = [new URL(this.site.address).hostname, ...MAP_HOSTS]
    const found = await Promise.all(
      hosts
        .filter((host) => host !== 'localhost')
        .map((host) => lookup(host, { all: true })),
    )
    const addresses = found.flat().map(({ address }) => address)
    shellWithInput(
      `block return out quick to { ${addresses.join(' ')} }\n`,
      'sudo',
      'pfctl',
      '-E',
      '-f',
      '-',
    )
  }

  async restoreSignal(): Promise<void> {
    await this.site.open()
    shell('sudo', 'pfctl', '-d')
  }

  allowData(): Promise<Facts> {
    return Promise.resolve({ 'the browser asks': false })
  }

  async takeBackup(page: Page): Promise<Facts> {
    // Safari asks a question or shows its share sheet. The picture shows which.
    await wait(5000)
    return {
      result: await page.driver.run(
        () =>
          document.querySelector('#backup-title ~ [role=status]')
            ?.textContent ?? 'Safari waits for an answer of the person.',
      ),
    }
  }

  /** A person cannot tap while the driver holds Safari, so this starts it again. */
  async showMenu(): Promise<Facts> {
    this.stop()
    this.#simctl('terminate', 'com.apple.mobilesafari')
    shell('open', '-a', 'Simulator', '--args', '-CurrentDeviceUDID', this.#id)
    this.#simctl('openurl', this.site.address)
    await wait(20_000)
    this.picture('menu-1')
    const first = this.#textsOnScreen()
    console.log(first)
    const steps: string[] = []
    for (const [index, name] of ['More', 'Share', 'View More'].entries()) {
      steps.push(`${name}: ${this.#tapOnScreen(name)}`)
      await wait(4000)
      this.picture(`menu-${index + 2}`)
      console.log(name, this.#textsOnScreen())
    }
    return { taps: steps.join(', ') }
  }

  #simctl(command: string, ...args: readonly string[]): void {
    shell('xcrun', 'simctl', command, this.#id, ...args)
  }

  /** The Simulator app gives the controls of the iPhone to the Mac by name. */
  #textsOnScreen(): string {
    return onSimulator(`
      set found to ""
      repeat with part in (entire contents of window 1)
        try
          set found to found & (role of part) & ":" & (description of part) & " / "
        end try
      end repeat
      return found`)
  }

  #tapOnScreen(name: string): string {
    return onSimulator(`
      repeat with part in (entire contents of window 1)
        try
          if description of part is "${name}" or name of part is "${name}" then
            click part
            return "yes"
          end if
        end try
      end repeat
      return "no"`)
  }
}
