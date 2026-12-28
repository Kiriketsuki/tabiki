/**
 * Replays all seven days of a past trip in flight mode. The signal goes away and
 * the browser stops completely before the replay starts.
 * node tests/phone/week.ts <android|chrome|iphone> [folder of a repository with a built app]
 */
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { ChromePhone } from './chrome.ts'
import { SafariPhone } from './iphone.ts'
import { control, inWindow, Page } from './page.ts'
import { AndroidPhone, OUT } from './phones.ts'
import { addTickets, importTrip, saveMap } from './prepare.ts'
import { relayedSite } from './relay.ts'
import { SafariTab } from './safari-tab.ts'
import { DAYS, replay, rowOf, TABLE_HEAD, type Shown } from './seven-days.ts'
import { builtSite, liveSite } from './site.ts'

/** The screen of a virtual phone shows a new page later than the page itself. */
const PAINT_TIME = 2500

const [kind, folder] = process.argv.slice(2)
const live = process.env['LIVE_SITE'] ?? ''
const phone = kind === 'iphone' ? await iPhone() : android()
const { site } = phone
const log = [`## Seven days in flight mode, ${phone.name}, ${site.address}`, '']
let hasFault = false

function android(): AndroidPhone {
  const site = folder ? builtSite(folder) : liveSite(live)
  return kind === 'chrome' ? new ChromePhone(site) : new AndroidPhone(site)
}

/** Without a folder, the iPhone opens the live site through the relay. */
async function iPhone(): Promise<SafariPhone> {
  const tab = new SafariTab()
  const site = folder
    ? builtSite(folder, { tab })
    : await relayedSite(live, tab)
  return new SafariPhone(site, tab)
}

function note(text: string): void {
  console.log(text)
  log.push(text)
}

async function attempt<Result>(
  name: string,
  work: () => Promise<Result>,
): Promise<Result | undefined> {
  try {
    return await work()
  } catch (error) {
    hasFault = true
    note(`- **${name}: ${String(error)}**`)
    phone.picture(`fault-${name.toLowerCase().replaceAll(' ', '-')}`)
    return undefined
  }
}

/** Puts the trip, its seven tickets and its map on the phone. */
async function prepare(page: Page): Promise<true> {
  await page.driver.open(`${site.address}/settings`)
  await page.see({ css: 'main', text: 'Version' })
  const version = await page.driver.run(
    () => /Version.*/.exec(document.body.innerText)?.[0],
  )
  note(`- ${version}`)
  await importTrip(page, site.address)
  await wait(PAINT_TIME)
  await phone.allowData()
  await addTickets(page, site.address)
  note(`- The window of the map: ${await saveMap(page, site.address)}`)
  return true
}

async function startWithoutSignal(): Promise<Page> {
  await phone.cutSignal()
  return new Page(await phone.restart())
}

async function replayWeek(page: Page): Promise<void> {
  const rows: string[] = []
  const mapTimes: string[] = []
  for (const day of DAYS) {
    let shown: Shown = {}
    for (const part of ['today', 'plan', 'ticket'] as const) {
      const name = `day ${day.number} ${part}`
      const found = await attempt(name, () =>
        page.driver.run(replay, part, day),
      )
      shown = { ...shown, ...found }
      await wait(PAINT_TIME)
      phone.picture(name.replaceAll(' ', '-'))
    }
    if (shown['ticket']) {
      await attempt(`day ${day.number} close the ticket`, () =>
        page.driver.tap(inWindow(control('Close'))),
      )
    }
    rows.push(rowOf(day, shown))
    mapTimes.push(`${shown['planSeconds'] ?? 'more than 40'} s`)
  }
  note(['', ...TABLE_HEAD, ...rows, ''].join('\n'))
  note(`- Wait for the large map, day by day: ${mapTimes.join(', ')}`)
  hasFault ||= rows.some((row) => row.includes('**'))
  const faults = await attempt('the messages of the page', () =>
    page.driver.run(
      () => (window as Window & { phoneFaults?: string[] }).phoneFaults ?? [],
    ),
  )
  const messages = phone instanceof ChromePhone ? phone.tab?.messages : []
  for (const fault of [...(faults ?? []), ...(messages ?? [])]) {
    note(`- The page said: ${fault}`)
  }
}

mkdirSync(OUT, { recursive: true })
await site.open()
const isReady = await attempt('import, tickets and map', async () =>
  prepare(new Page(await phone.start())),
)
const page = isReady
  ? await attempt('start without a signal', startWithoutSignal)
  : undefined
if (page) await replayWeek(page)
else if (isReady && phone instanceof SafariPhone) phone.saveLog()

writeFileSync(`${OUT}/results.md`, log.join('\n'))
const summary = process.env['GITHUB_STEP_SUMMARY']
if (summary) appendFileSync(summary, log.join('\n'))
phone.kill()
site.close()
process.exit(hasFault ? 1 : 0)
