/**
 * Taps on links to a map on a virtual phone, as a finger does.
 * node tests/phone/map-links.ts <iphone | android with | android without>
 * On Android, "with" and "without" say if the phone has a map app.
 */
import { execFile, execFileSync } from 'node:child_process'
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { promisify } from 'node:util'
import { Page } from './page.ts'
import { AndroidPhone, OUT } from './phones.ts'
import { importTrip } from './prepare.ts'
import { SafariTab } from './safari-tab.ts'
import { DAYS, replay } from './seven-days.ts'
import { builtSite } from './site.ts'

const [kind, maps] = process.argv.slice(2)
const APPLE = 'https://maps.apple.com/?daddr=41.1456,-8.6103&dirflg=w'
const GOOGLE =
  'https://www.google.com/maps/dir/?api=1&destination=41.1456,-8.6103&travelmode=walking'
const LINKS_PORT = 4300
const LINKS = `http://localhost:${LINKS_PORT}/`
const BROWSERS = {
  Firefox: 'org.mozilla.firefox',
  Chrome: 'com.android.chrome',
} as const
const MAPS = 'com.google.android.apps.maps'
const log = [`## Map links, ${kind} ${maps ?? ''}`, '']

function note(text: string): void {
  console.log(text)
  log.push(text)
}

/** A page with one link, that opens a new tab as Tabiki does. */
async function serveLink(link: string): Promise<void> {
  const page = `<!doctype html><title>Links</title><meta name="viewport" content="width=device-width"><body style="font:28px sans-serif;padding:120px 24px"><a target="_blank" rel="noopener noreferrer" href="${link.replaceAll('&', '&amp;')}">Way on foot</a>`
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    response.end(page)
  })
  await new Promise<void>((done) =>
    server.listen(LINKS_PORT, '127.0.0.1', done),
  )
}

async function part(name: string, work: () => Promise<void>): Promise<void> {
  note(`\n### ${name}\n`)
  try {
    await work()
  } catch (error) {
    note(`**Fault:** ${String(error).slice(0, 600)}`)
  }
}

const adb = (command: string): string =>
  execFileSync('adb', ['shell', command], { timeout: 60_000 }).toString()

/** The app that the person sees now. */
const inFront = (): string =>
  /topResumedActivity=.*? (\S+\/\S+)/.exec(
    adb('dumpsys activity activities'),
  )?.[1] ?? 'unknown'

/** Keeps each sign of a lost focus, and when the line of the page came. */
function watchPage(): void {
  const start = performance.now()
  const seen: string[] = []
  Object.assign(window, { seen })
  const say = (text: string) =>
    seen.push(`${((performance.now() - start) / 1000).toFixed(1)} s ${text}`)
  addEventListener(
    'click',
    ({ target }) =>
      say(`tap on "${(target as HTMLElement).innerText.trim().slice(0, 20)}"`),
    true,
  )
  for (const name of ['blur', 'focus', 'pagehide', 'pageshow']) {
    addEventListener(name, () => say(name))
  }
  document.addEventListener('visibilitychange', () =>
    say(document.visibilityState),
  )
  let isShown = false
  new MutationObserver(() => {
    const isNow = document.body.innerText.includes('If no map app opens')
    if (isNow !== isShown) say(isNow ? 'THE LINE COMES' : 'the line goes')
    isShown = isNow
  }).observe(document.body, { childList: true, subtree: true })
}

const readPage = () => {
  const line = [
    ...document.querySelectorAll<HTMLElement>('[role=alert], [role=status]'),
  ].find((element) => element.innerText.includes('If no map app opens'))
  return {
    seen: (window as Window & { seen?: string[] }).seen ?? [],
    line: line?.parentElement?.innerText.replaceAll('\n', ' / ') ?? 'no line',
  }
}

async function android(): Promise<void> {
  const tab = new SafariTab()
  const site = builtSite('app', { tab })
  const phone = new AndroidPhone(site)
  const question = /^(Open|Open in app|Open link|Just once|Allow|Continue)$/i
  const cards =
    /^(Continue|Cancel|Not now|Skip|Don.t allow|No thanks|Got it|Accept & continue|Use without an account)$/i
  /** Android sometimes cannot read its screen for a moment. */
  const patiently = async <Result>(
    work: () => Promise<Result> | Result,
    isGood: (result: Result) => boolean,
    limit: number,
  ): Promise<Result | undefined> => {
    const end = Date.now() + limit
    let found: Result | undefined
    do {
      try {
        found = await work()
        if (isGood(found)) return found
      } catch (error) {
        console.log(String(error).slice(0, 120))
      }
      await wait(500)
    } while (Date.now() < end)
    return found
  }
  const tapOn = async (name: RegExp, limit: number) =>
    (await patiently(() => phone.tapOnScreen(name), Boolean, limit)) === true
  const look = async (name: string, ms = 0) => {
    await wait(ms)
    phone.picture(name)
    const found = await patiently(() => phone.textsOnScreen(), Boolean, 8000)
    const texts = (found ?? 'not readable').slice(0, 420)
    note(`- **${name}:** in front \`${inFront()}\`, on the screen: ${texts}`)
  }
  const dismiss = async () => {
    for (let quiet = 0, turn = 0; quiet < 3 && turn < 14; turn++) {
      await wait(1500)
      quiet = (await tapOn(cards, 500)) ? 0 : quiet + 1
    }
  }
  const open = (browser: string, url: string) =>
    adb(`am start -a android.intent.action.VIEW -d '${url}' -p ${browser}`)

  if (maps === 'without') {
    note(`- ${adb(`pm disable-user --user 0 ${MAPS}`).trim()}`)
  }
  adb(
    'echo "chrome --disable-fre --no-default-browser-check --no-first-run" > /data/local/tmp/chrome-command-line; am set-debug-app --persistent com.android.chrome',
  )
  note(
    `- apps for a geo link: ${adb("cmd package query-activities --brief -a android.intent.action.VIEW -d 'geo:0,0?q=1,1'").trim().replaceAll(/\s+/g, ' ')}`,
  )
  // The phone stands in Porto, a short walk from the place of the link.
  for (const app of [MAPS, ...Object.values(BROWSERS)]) {
    for (const exact of ['FINE', 'COARSE']) {
      try {
        adb(`pm grant ${app} android.permission.ACCESS_${exact}_LOCATION`)
      } catch (error) {
        note(`- ${String(error).split('\n')[0]}`)
      }
    }
  }
  const position = ['emu', 'geo', 'fix', '-8.6119', '41.1500']
  execFileSync('adb', position, { timeout: 30_000 })
  if (maps === 'with') {
    // The first start of Maps asks for a sign-in and can lose the link.
    adb(`monkey -p ${MAPS} -c android.intent.category.LAUNCHER 1`)
    await tapOn(/^Skip$/i, 30_000)
    await look('0-maps-is-ready', 8000)
    adb(`am force-stop ${MAPS}`)
  }
  await serveLink(GOOGLE)
  await site.open()
  for (const [name, browser] of Object.entries(BROWSERS)) {
    adb(`monkey -p ${browser} -c android.intent.category.LAUNCHER 1`)
    await dismiss()
    await part(`${name}, the Google link`, async () => {
      open(browser, LINKS)
      await wait(6000)
      if (!(await tapOn(/^Way on foot$/, 40_000))) {
        await look(`${name}-link-0-no-link`)
        throw new Error('No link on the screen.')
      }
      await look(`${name}-link-1-after-the-tap`, 9000)
      for (let turn = 2; turn < 5; turn++) {
        // The window of Google also has "Continue", and that opens its store.
        const isWeb = await tapOn(/^Keep using web$/i, 1500)
        if (!isWeb && !(await tapOn(question, 1500))) break
        await look(`${name}-link-${turn}-after-the-answer`, 9000)
      }
      // Google Maps asks for a sign-in first, and the way comes after that.
      if (inFront().includes(MAPS) && (await tapOn(/^Skip$/i, 5000))) {
        await look(`${name}-link-5-in-maps`, 12_000)
      }
    })
    adb(`am force-stop ${MAPS}`)
    await part(`${name}, "Open in Maps" on Today`, async () => {
      await tab.meet(() => void open(browser, `${site.address}/`))
      const page = new Page(tab)
      await importTrip(page, site.address)
      await wait(3000)
      await patiently(() => phone.allowData(), Boolean, 5000)
      await page.driver.run(replay, 'today', DAYS[4])
      const link = await page.driver.run(() =>
        [...document.querySelectorAll('a')]
          .find((element) => element.innerText.includes('Open in Maps'))
          ?.getAttribute('href'),
      )
      note(`- the link: \`${link}\``)
      await page.driver.run(watchPage)
      await look(`${name}-today-1-before`)
      // Chrome does not always tell Android the texts of a page. Then the page
      // gives the position of its button, and the finger taps there.
      if (!(await tapOn(/^Open in Maps$/, 10_000))) {
        const spot = await page.driver.run(() => {
          const button = [...document.querySelectorAll('a')].find((element) =>
            element.innerText.includes('Open in Maps'),
          )
          const box = button?.getBoundingClientRect()
          if (!box) throw new Error('No button on the page.')
          return {
            x: (box.x + box.width / 2) * devicePixelRatio,
            y: (box.y + box.height / 2) * devicePixelRatio,
          }
        })
        const dump = ['exec-out', 'uiautomator', 'dump', '/dev/tty']
        const screen = execFileSync('adb', dump, { timeout: 60_000 }).toString()
        const top = /Web ?View"[^>]*bounds="\[\d+,(\d+)\]/.exec(screen)?.[1]
        if (!top) throw new Error(`No page on the screen: ${screen}`)
        note(`- a tap by position: ${JSON.stringify(spot)}, top ${top}`)
        // Chrome counts its bar of 56 dp as a part of the page.
        const y = spot.y + Number(top) + 56 * (306 / 160)
        adb(`input tap ${Math.round(spot.x)} ${Math.round(y)}`)
        await wait(1500)
      }
      await look(`${name}-today-2-after-3-seconds`, 1500)
      for (let turn = 3; turn < 5; turn++) {
        if (!inFront().includes(browser)) break
        if (!(await tapOn(question, 1500))) break
        await look(`${name}-today-${turn}-after-the-answer`, 6000)
      }
      if (!inFront().includes(browser)) {
        await wait(6000)
        adb(`monkey -p ${browser} -c android.intent.category.LAUNCHER 1`)
        await look(`${name}-today-5-back-in-the-browser`, 4000)
      }
      const { seen, line } = await page.driver.run(readPage)
      note(`- the page saw: ${seen.join(', ')}`)
      note(`- the line now: ${line}`)
    })
    adb(`am force-stop ${browser}; am force-stop ${MAPS}`)
  }
}

/** The small server must answer while a command runs, so nothing here blocks. */
const start = promisify(execFile)

async function iPhone(): Promise<void> {
  const udid = process.env['UDID'] ?? ''
  await serveLink(APPLE)
  const simctl = async (command: string, ...args: readonly string[]) => {
    try {
      const all = ['simctl', command, udid, ...args]
      await start('xcrun', all, { timeout: 120_000 })
    } catch (error) {
      note(`- ${command}: ${String(error).split('\n')[0]}`)
    }
  }
  const taps = async (...steps: readonly string[]) => {
    const project = ['-project', 'tests/phone/taps/PhoneTaps.xcodeproj']
    const build = ['-derivedDataPath', `${process.env['RUNNER_TEMP']}/build`]
    const phone = ['-scheme', 'PhoneTaps', '-destination', `id=${udid}`]
    const env = {
      ...process.env,
      TEST_RUNNER_TAPS: steps.join('|'),
      TEST_RUNNER_OUT: resolve(OUT),
    }
    try {
      await start(
        'xcodebuild',
        ['test-without-building', ...project, ...phone, ...build],
        { env, timeout: 900_000, maxBuffer: 64 * 1024 * 1024 },
      )
    } catch (error) {
      note(`- the test tool: ${String(error).slice(0, 200)}`)
    }
    note(readFileSync(`${OUT}/taps.txt`, 'utf8').replaceAll(/^/gm, '    '))
  }
  const safari = 'com.apple.mobilesafari'
  const tips = ['com.apple.TipKit.HideAllTips', '-bool', 'YES']
  await simctl('spawn', 'defaults', 'write', safari, ...tips)
  await simctl('spawn', 'defaults', 'write', '-g', ...tips)
  // The phone stands in Porto, a short walk from the place of the link.
  await simctl('privacy', 'grant', 'location', 'com.apple.Maps')
  await simctl('location', 'set', '41.1500,-8.6119')
  await part('The welcome of Maps', () =>
    taps(
      ...['app:com.apple.Maps', 'wait:5', 'tap:Not Now', 'tap:Continue'],
      ...['app:com.apple.springboard', 'tap:Allow While Using App'],
      ...['app:com.apple.Maps', 'wait:3', 'look:0-maps-welcome'],
    ),
  )
  await part('Safari, the Apple link', async () => {
    await simctl('terminate', 'com.apple.Maps')
    await simctl('openurl', LINKS)
    await wait(20_000)
    await taps(
      ...[`app:${safari}`, 'look:1-link', 'tap:Way on foot', 'wait:6'],
      ...['state:com.apple.Maps', 'app:com.apple.springboard'],
      ...['look:2-after-the-tap', 'tap:Open', 'wait:10'],
      ...['state:com.apple.Maps', 'app:com.apple.Maps'],
      ...['look:3-maps', 'tap:Not Now', 'tap:Continue', 'wait:12'],
      'look:4-maps-later',
    )
  })
}

mkdirSync(OUT, { recursive: true })
await part('The phone', kind === 'iphone' ? iPhone : android)
writeFileSync(`${OUT}/map-links.md`, log.join('\n'))
const summary = process.env['GITHUB_STEP_SUMMARY']
if (summary) appendFileSync(summary, `${log.join('\n')}\n`)
process.exit(0)
