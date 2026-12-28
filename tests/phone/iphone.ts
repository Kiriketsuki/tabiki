import { execFileSync } from 'node:child_process'
import { lookup } from 'node:dns/promises'
import { writeFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import type { Page } from './page.ts'
import { OUT, pictureFile, type Phone } from './phones.ts'
import type { SafariTab } from './safari-tab.ts'
import type { Site } from './site.ts'
import type { Facts } from './walk.ts'

const SAFARI = 'com.apple.mobilesafari'
const MAP_HOST = 'tiles.openfreemap.org'
const COMMAND_LIMIT = 120_000
const id = process.env['UDID'] ?? ''

const shell = (command: string, ...args: readonly string[]): string =>
  execFileSync(command, args, {
    timeout: COMMAND_LIMIT,
    maxBuffer: 256 * 1024 * 1024,
  }).toString()

const simctl = (command: string, ...args: readonly string[]): string =>
  shell('xcrun', 'simctl', command, id, ...args)

/**
 * On a slow Mac this command can stop too early, while Safari still opens the
 * page. So a fault here ends nothing. The walk waits for the page anyway.
 */
function openUrl(address: string): void {
  for (let turn = 1; turn <= 2; turn++) {
    try {
      simctl('openurl', address)
      return
    } catch (error) {
      console.log(`Open the page, try ${turn}: ${String(error).split('\n')[0]}`)
    }
  }
}

/** A normal tab of Safari in the simulator of Xcode. */
export class SafariPhone implements Phone {
  readonly name = 'Safari on iPhone'
  readonly site: Site
  readonly #tab: SafariTab

  constructor(site: Site, tab: SafariTab) {
    this.site = site
    this.#tab = tab
  }

  async start(): Promise<SafariTab> {
    // A tip of iOS lies on top of the page and takes the taps.
    const tips = 'com.apple.TipKit.HideAllTips'
    for (const domain of [SAFARI, '-g']) {
      simctl('spawn', 'defaults', 'write', domain, tips, '-bool', 'YES')
    }
    return this.restart()
  }

  async restart(): Promise<SafariTab> {
    this.kill()
    await wait(2000)
    await this.#tab.meet(() => {
      openUrl(`${this.site.address}/`)
    }, 'tab')
    return this.#tab
  }

  /** Stops Safari completely, as a swipe in the list of open apps does. */
  kill(): void {
    try {
      simctl('terminate', SAFARI)
    } catch {
      // Safari did not run.
    }
  }

  stop(): void {
    this.kill()
  }

  /** Keeps what Safari and WebKit wrote in the last minutes. */
  saveLog(): void {
    const about = ['WebKit', 'Safari', 'networkd']
      .map((process) => `process CONTAINS "${process}"`)
      .join(' OR ')
    const rule = `(${about}) AND (messageType == error OR messageType == fault OR eventMessage CONTAINS[c] "serviceworker")`
    const args = ['log', 'show', '--last', '4m', '--style', 'compact']
    try {
      const text = simctl('spawn', ...args, '--predicate', rule)
      writeFileSync(`${OUT}/safari-log.txt`, text.slice(-3_000_000))
    } catch (error) {
      console.log(`No log: ${String(error).slice(0, 300)}`)
    }
  }

  /** The walk goes on without a picture, when a slow Mac takes too long for it. */
  picture(name: string): void {
    try {
      simctl('io', 'screenshot', pictureFile(name))
    } catch (error) {
      console.log(`No picture ${name}: ${String(error).split('\n')[0]}`)
    }
  }

  /**
   * The simulator uses the network of the Mac and has no flight mode. So the
   * server of the app and the server of the map refuse each connection.
   */
  async cutSignal(): Promise<void> {
    this.#tab.isInFlightMode = true
    this.site.close()
    const found = await lookup(MAP_HOST, { all: true })
    const addresses = found.map(({ address }) => address).join(' ')
    const rule = `block return out quick to { ${addresses} }\n`
    execFileSync('sudo', ['pfctl', '-E', '-f', '-'], { input: rule })
  }

  async restoreSignal(): Promise<void> {
    await this.site.open()
    this.#tab.isInFlightMode = false
    shell('sudo', 'pfctl', '-d')
  }

  /** Safari asks nothing. */
  allowData(): Promise<Facts> {
    return Promise.resolve({ 'the browser asks': false })
  }

  async takeBackup(page: Page): Promise<Facts> {
    // Safari asks a question or shows its share sheet. The picture shows which.
    await wait(5000)
    const result = await page.driver.run(
      () =>
        document.querySelector('#backup-title ~ [role=status]')?.textContent ??
        'Safari waits for an answer of the person.',
    )
    return { result }
  }

  showMenu(): Promise<Facts> {
    return Promise.resolve({})
  }
}
