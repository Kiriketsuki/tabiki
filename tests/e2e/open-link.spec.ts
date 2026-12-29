import { once } from 'node:events'
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join } from 'node:path'
import { expect, test, type Page, type Route } from '@playwright/test'
import { expectNoFault } from '@test/helpers/accessibility'
import {
  buildSite,
  importSample,
  serveSite,
  SITE,
  TYPES,
} from '@test/helpers/built-site'
import { serveTiles } from '@test/helpers/map-tiles'

// One browser publishes, and a second one opens the link. Both run the built app with
// the real database. Only Firestore is made up.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Allow-Methods': '*',
}
/** The words on a control that changes a trip. */
const EDIT =
  /\b(add|edit|delete|remove|skip|later|longer|put back|undo|unlink|link|attach|assign|save|set up|move|rename|new booking|share with)\b/i
const SAVE_MAP = 'Save the map for use without a signal'
/** These change only what this phone keeps, so everybody can use them. */
const ALLOWED = ['Copy link', SAVE_MAP, 'Remove this trip from my phone']

let site = ''

test.use({
  serviceWorkers: 'block',
  viewport: { width: 390, height: 664 },
  hasTouch: true,
})
test.describe.configure({ timeout: 90_000 })

test.beforeAll(async ({}, testInfo) => {
  test.setTimeout(120_000)
  site = testInfo.outputPath('site')
  await buildSite(site, {
    VITE_FIREBASE_PROJECT_ID: 'demo-tabiki',
    VITE_FIREBASE_API_KEY: 'made-up',
  })
})

class Firestore {
  readonly documents = new Map<string, unknown>()
  /** While it is set, the server gives no other answer. */
  fault: 'no signal' | 404 | 429 | null = null
  /** Each address that a page asked for outside the app. */
  readonly asked: string[] = []
  writes = 0
  /** An earlier route of the test answers the map tiles. */
  hasTiles = false

  async connect(page: Page): Promise<void> {
    await page.route(/^https:/, (route) => {
      const url = new URL(route.request().url())
      if (url.origin === SITE) return serveSite(route, site)
      this.asked.push(url.href)
      if (this.fault === 'no signal') return route.abort()
      const answer = (json: unknown, status = 200) =>
        route.fulfill({ status, headers: CORS, json })
      if (url.hostname === 'firestore.googleapis.com') {
        return this.#answer(route, url, answer)
      }
      if (url.hostname === 'identitytoolkit.googleapis.com') {
        return answer({
          localId: 'planner',
          idToken: 'id',
          refreshToken: 'refresh',
          expiresIn: '3600',
        })
      }
      if (url.hostname === 'securetoken.googleapis.com') {
        // After a reload, the first publish renews the sign-in.
        return answer({
          user_id: 'planner',
          id_token: 'id',
          refresh_token: 'refresh',
          expires_in: '3600',
        })
      }
      return this.hasTiles ? route.fallback() : route.abort()
    })
  }

  #answer(
    route: Route,
    url: URL,
    answer: (json: unknown, status?: number) => Promise<void>,
  ): Promise<void> {
    const id = url.pathname.split('/').at(-1)!
    if (route.request().method() === 'PATCH') {
      const { fields } = route.request().postDataJSON() as { fields: unknown }
      this.documents.set(id, fields)
      this.writes += 1
      return answer({ fields })
    }
    if (this.fault) {
      return answer({ error: { code: this.fault } }, Number(this.fault))
    }
    const fields = this.documents.get(id)
    return fields ? answer({ fields }) : answer({ error: { code: 404 } }, 404)
  }
}

async function publish(page: Page, choose: string[] = []): Promise<string> {
  await importSample(page)
  await page.getByRole('link', { name: /Share with your group/ }).tap()
  await page.getByLabel('Email').fill('planner@example.com')
  await page.getByLabel('Password').fill('made-up-password')
  await page.getByRole('button', { name: 'Sign in' }).tap()
  for (const name of choose) {
    await page.getByRole('switch', { name }).tap()
  }
  await page.getByRole('button', { name: 'Publish the trip' }).tap()
  return page.getByLabel('Link to the trip').inputValue()
}

/** The list still moves when the trip opens, so a first tap can miss the button. */
async function openAllDays(page: Page): Promise<void> {
  const open = page.getByRole('button', { name: 'Open all days' })
  const close = page.getByRole('button', { name: 'Close all days' })
  await expect(open.or(close)).toBeVisible()
  await expect(async () => {
    if (await open.isVisible()) await open.tap({ timeout: 2_000 })
    await expect(close).toBeVisible({ timeout: 2_000 })
  }).toPass({ timeout: 20_000 })
}

/** Fails when the page shows a control that changes the trip. */
async function expectNoEdit(page: Page): Promise<void> {
  const names = await page
    .locator('button, a, input, select, textarea, [role=button]')
    .evaluateAll((elements) =>
      elements
        .filter((element) => element.checkVisibility())
        .map(
          (element) =>
            element.getAttribute('aria-label') ??
            element.textContent?.replace(/\s+/g, ' ').trim() ??
            '',
        ),
    )
  expect(names.length).toBeGreaterThan(3)
  expect(
    names.filter((name) => EDIT.test(name) && !ALLOWED.includes(name)),
  ).toEqual([])
}

test('the group opens the link, reads the trip and cannot change it', async ({
  browser,
}) => {
  const firestore = new Firestore()
  const planner = await browser.newPage()
  await firestore.connect(planner)
  const link = await publish(planner)

  const viewer = await (await browser.newContext()).newPage()
  await firestore.connect(viewer)
  firestore.asked.length = 0
  await viewer.goto(link)

  await test.step('the page shows one sentence and waits for the tap', async () => {
    const open = viewer.getByRole('button', { name: 'Open trip' })
    // The first start opens a new database, and WebKit is slow at that.
    await expect(open).toBeVisible({ timeout: 30_000 })
    // The dialog for a full phone is in the page, but nobody sees it.
    const controls = viewer.locator('button, a, input, nav')
    await expect(controls.filter({ visible: true })).toHaveCount(1)
    await viewer.waitForTimeout(500)
    expect(firestore.asked).toEqual([])
    await open.tap()
  })

  await test.step('the address loses the secret', async () => {
    await expect(viewer.getByText('Shared with you')).toBeVisible()
    await expect(viewer.getByText('open it in')).toHaveCount(0)
    expect(viewer.url()).toMatch(/\/trips\/shared-[0-9a-f]{32}$/)
    const secret = link.split('#')[1]
    expect(firestore.asked.join()).not.toContain(secret)
    await viewer.goBack()
    expect(viewer.url()).not.toContain(secret)
    await viewer.goForward()
  })

  await test.step('the plan and a stop show no edit control', async () => {
    await openAllDays(viewer)
    await expectNoEdit(viewer)
    await viewer.getByText('Arrive in Lisbon on EX101').first().tap()
    await expect(viewer.getByText('Place:')).toBeVisible()
    await expectNoEdit(viewer)
    await viewer.getByRole('button', { name: 'Close', exact: true }).tap()
  })

  await test.step('the bookings show no code, no cost and no edit control', async () => {
    await expect(viewer.getByRole('tab', { name: 'budget' })).toHaveCount(0)
    await viewer.getByRole('tab', { name: 'bookings' }).tap()
    await expect(viewer.getByText('Flight to Lisbon')).toBeVisible()
    await expect(viewer.getByText('XXX')).toHaveCount(0)
    await expectNoEdit(viewer)
    await viewer.getByText('Flight to Lisbon').tap()
    await expect(viewer.getByText('Code not shared.')).toBeVisible()
    await expect(viewer.getByText('EX101').first()).toBeVisible()
    await expectNoEdit(viewer)
    const page = viewer.url()
    await viewer.goto(page.replace(/[^/]+$/, 'new'))
    await expect(
      viewer.getByRole('heading', { name: 'Booking not found' }),
    ).toBeVisible()
    await expectNoEdit(viewer)
  })

  await test.step('Today shows the next stop and no quick change', async () => {
    const plan = viewer.url().replace(/\/bookings.*$/, '')
    await viewer.clock.setFixedTime(new Date('2027-05-10T07:00:00Z'))
    await viewer.goto(`${plan}/today`)
    const stop = viewer.getByRole('heading', { level: 2 }).first()
    await expect(stop).toBeVisible()
    await expectNoEdit(viewer)
    await expect(viewer.getByText(/Published .* Checked/)).toBeVisible()
    await viewer.locator('.today-current, .today-list button').first().tap()
    await expect(viewer.getByRole('dialog')).toBeVisible()
    await expect(viewer.getByRole('switch')).toHaveCount(0)
    await expectNoEdit(viewer)
  })

  await test.step('the list says that the trip is shared', async () => {
    await viewer.goto(SITE)
    await expect(viewer.getByText('Shared with you')).toBeVisible()
  })

  await test.step('the viewer removes the trip, and the link brings it back', async () => {
    const open = viewer.getByRole('button', { name: 'Open trip' })
    await viewer.goto(link)
    await open.tap()
    const start = { name: 'Remove this trip from my phone' }
    await viewer.getByRole('button', start).tap()
    await expect(viewer.getByText('The link still works.')).toBeVisible()
    await viewer.getByRole('button', { name: 'Keep trip' }).tap()
    await viewer.getByRole('button', start).tap()
    const second = await viewer.context().newPage()
    await firestore.connect(second)
    await second.goto(viewer.url())
    const checkNow = second.getByRole('button', { name: 'Check now' })
    await expect(checkNow).toBeVisible({ timeout: 20_000 })
    await viewer.bringToFront()
    const { writes } = firestore
    await viewer.getByRole('button', { name: 'Remove trip' }).tap()
    await expect(viewer.getByText('No trips yet.')).toBeVisible()
    // The app can check for a new version in the same moment, but it writes nothing.
    expect(firestore.writes).toBe(writes)

    // The second window learns it by itself when the person returns to it, and it
    // blames nobody.
    await second.bringToFront()
    await second.evaluate(() =>
      document.dispatchEvent(new Event('visibilitychange')),
    )
    const gone = { name: 'This trip is not on this phone any more' }
    await expect(second.getByRole('heading', gone)).toBeVisible()
    await expect(second.getByText('Shared with you')).toHaveCount(0)
    await expect(second.getByText('The planner stopped')).toHaveCount(0)
    await second.close()
    await viewer.bringToFront()

    await viewer.goto(link)
    await open.tap()
    await expect(viewer.getByText('Shared with you')).toBeVisible()
  })
})

test('a friend takes the link from the web to a fresh copy and gets one trip', async ({
  browser,
}) => {
  const firestore = new Firestore()
  const planner = await browser.newPage()
  await firestore.connect(planner)
  const link = await publish(planner)
  const writes = firestore.writes
  const web = await browser.newPage()
  await web.addInitScript(() => {
    let saved = ''
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText(text: string) {
          saved = text
          return Promise.resolve()
        },
        readText: () => Promise.resolve(saved),
      },
    })
  })
  await firestore.connect(web)
  await web.goto(link)
  await web.getByRole('button', { name: 'Open trip' }).tap()
  await expect(web.getByText('Shared with you')).toBeVisible()
  await expect(web.getByText(/Published .* Checked/)).toBeVisible()
  await web.getByRole('button', { name: 'Copy link' }).tap()
  const copied = await web.evaluate(() => navigator.clipboard.readText())
  expect(copied === link).toBe(true)
  const address = web.url()

  // The app has its own database. Both pages use this same reader.
  const fresh = await browser.newPage()
  await firestore.connect(fresh)
  await fresh.goto(SITE)
  await fresh.getByRole('link', { name: 'Open a shared trip' }).tap()
  await fresh.getByLabel('Link to the trip').fill(copied)
  firestore.fault = 'no signal'
  await fresh.getByRole('button', { name: 'Open trip' }).tap()
  await expect(fresh.getByText('There is no signal')).toBeVisible()
  firestore.fault = null
  await fresh.getByRole('button', { name: 'Try again' }).tap()
  await expect(fresh.getByText('Shared with you')).toBeVisible()
  expect(fresh.url() === address).toBe(true)
  await fresh.goto(link)
  await fresh.getByRole('button', { name: 'Open trip' }).tap()
  await expect(fresh.getByText('Shared with you')).toBeVisible()
  expect(fresh.url() === address).toBe(true)
  await fresh.getByRole('link', { name: 'Trips' }).tap()
  await expect(fresh.locator('[data-trip-id^="shared-"]')).toHaveCount(1)
  await expect(web.getByText('Shared with you')).toBeVisible()
  expect(firestore.writes).toBe(writes)
  expect(firestore.asked.join().includes(link.split('#')[1])).toBe(false)
})

test('the days keep their place while the line of the shared trip loads', async ({
  browser,
}) => {
  const firestore = new Firestore()
  const planner = await browser.newPage()
  await firestore.connect(planner)
  const link = await publish(planner)
  const iPhone =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1'

  // Safari on an iPhone has one more line there, with the steps for the home screen.
  for (const [width, userAgent] of [
    [390, undefined],
    [320, iPhone],
  ] as const)
    await test.step(`at ${width}`, async () => {
      const context = await browser.newContext({
        userAgent,
        viewport: { width, height: 664 },
        hasTouch: true,
        serviceWorkers: 'block',
      })
      const viewer = await context.newPage()
      await firestore.connect(viewer)
      // On a slow signal, the code of the line comes seconds after the days. WebKit can
      // take a file of an earlier visit from its memory, so this is the first visit.
      let send = () => {}
      const isSent = new Promise<void>((done) => (send = done))
      await viewer.route(/FollowedTripRow-[^/]+\.js/, async (route) => {
        await isSent
        await route.fallback()
      })
      await viewer.goto(link)
      await viewer.getByRole('button', { name: 'Open trip' }).tap()
      const checkNow = viewer.getByRole('button', { name: 'Check now' })
      const day = viewer.getByRole('button', { name: /^Day 1/ })
      const top = async () => (await day.boundingBox())?.y
      await expect(day).toBeVisible({ timeout: 20_000 })
      await viewer.waitForTimeout(1500)
      const before = await top()
      expect(before).toBeGreaterThan(0)
      await expect(checkNow).toHaveCount(0)

      send()
      await expect(checkNow).toBeVisible()
      await expect(viewer.getByText(/Published .* Checked/)).toBeVisible()
      await viewer.waitForTimeout(500)
      expect(await top()).toBe(before)
      await context.close()
    })
})

test('a friend inside Telegram reads the trip and finds the way to the browser', async ({
  browser,
}) => {
  const firestore = new Firestore()
  const planner = await browser.newPage()
  await firestore.connect(planner)
  const link = await publish(planner)
  const secret = link.split('#')[1]

  const context = await browser.newContext({
    userAgent:
      'Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
  })
  await context.addInitScript(() => {
    Object.assign(window, { TelegramWebviewProxy: {} })
  })
  const friend = await context.newPage()
  await firestore.connect(friend)
  await friend.goto(link)
  await friend.getByRole('button', { name: 'Open trip' }).tap()
  await expect(friend.getByText('Shared with you')).toBeVisible()
  await expect(friend.getByText('Arrive in Lisbon').first()).toBeAttached()

  const line = friend.getByText(
    'To keep this trip for flight mode, open it in your browser first.',
  )
  await expect(line).toBeVisible()
  const way = friend.getByRole('link', { name: 'Open in browser' })
  // The browser gives the address to Telegram in this form.
  const address = await way.evaluate((a) => (a as HTMLAnchorElement).href)
  expect(address).toBe(
    `${link.replace(/^https/, 'intent')}#Intent;scheme=https;end`,
  )
  await expectNoFault(friend, 'shared trip inside Telegram')

  await friend.getByRole('button', { name: 'Hide this' }).tap()
  await expect(line).toHaveCount(0)
  await friend.reload()
  await expect(friend.getByText(/Published .* Checked/)).toBeVisible()
  await expect(line).toHaveCount(0)
  expect(firestore.asked.join()).not.toContain(secret)
})

test('a friend reads the trip in an app window that has no local storage', async ({
  browser,
}) => {
  const firestore = new Firestore()
  const planner = await browser.newPage()
  await firestore.connect(planner)
  const link = await publish(planner)

  const context = await browser.newContext({
    userAgent:
      'Mozilla/5.0 (Linux; Android 15; K; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36',
  })
  // A WebView gives null until its app turns the storage on.
  await context.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { value: null })
  })
  const friend = await context.newPage()
  const faults: string[] = []
  friend.on('pageerror', (error) => {
    // WebKit reports a delayed resize as an error, and nothing breaks.
    if (!error.message.includes('ResizeObserver loop')) {
      faults.push(String(error))
    }
  })
  await firestore.connect(friend)
  await friend.goto(link)
  await friend.getByRole('button', { name: 'Open trip' }).tap()
  await expect(friend.getByText('Shared with you')).toBeVisible()
  const line = friend.getByText('open it in your browser first.')
  await expect(line).toBeVisible()
  await expect(friend.getByRole('link', { name: 'Open in' })).toHaveCount(0)
  await friend.getByRole('button', { name: 'Hide this' }).tap()
  await expect(line).toHaveCount(0)

  await friend.goto(`${friend.url().replace(/\?.*$/, '')}/today`)
  await expect(friend.getByRole('heading', { level: 2 }).first()).toBeVisible()
  await friend.goto(SITE)
  await expect(friend.getByText('Shared with you')).toBeVisible()
  expect(faults).toEqual([])
})

test('the group taps through Today and the booking page and changes nothing', async ({
  browser,
}) => {
  const firestore = new Firestore()
  const planner = await browser.newPage()
  await firestore.connect(planner)
  const link = await publish(planner)
  const viewer = await (await browser.newContext()).newPage()
  await firestore.connect(viewer)
  const { promise, resolve } = Promise.withResolvers<void>()
  await viewer.route(/FollowedTripRow-[^/]+\.js/, async (route) => {
    await promise
    await new Promise((done) => setTimeout(done, 1000))
    await route.fallback()
  })
  await viewer.goto(link)
  await expect(viewer.getByRole('button', { name: 'Open trip' })).toBeVisible()
  await expectNoFault(viewer, 'page of a shared link')
  await viewer.getByRole('button', { name: 'Open trip' }).tap()
  await expect(viewer.getByText('Shared with you')).toBeVisible()
  const copy = viewer.getByRole('button', { name: 'Copy link', exact: true })
  const room = viewer
    .locator('.followed-row button')
    .filter({ hasText: 'Copy link' })
  await expect(room).toHaveCSS('visibility', 'hidden')
  expect(
    await room.evaluate((button) => {
      button.focus()
      return document.activeElement === button
    }),
  ).toBe(false)
  expect(await viewer.locator('body').ariaSnapshot()).not.toContain(
    'button "Copy link"',
  )
  const start = Date.now()
  resolve()
  const before = await copy.count()
  const oldScan = Promise.allSettled([expectNoFault(viewer, 'shared trip')])
  // The title appears while the buttons of the shared trip still load.
  await expect(
    viewer.getByRole('button', { name: 'Copy link', exact: true }),
  ).toBeVisible()
  const after = await copy.count()
  const elapsed = Date.now() - start
  const [old] = await oldScan
  if (old.status === 'rejected') {
    const faults = old.reason?.matcherResult?.actual
    if (
      !Array.isArray(faults) ||
      faults.length !== 1 ||
      !/^shared trip, (light|dark): button-name \(1\) at button\[data-v-[a-f0-9]+=""\]:nth-child\(2\)$/.test(
        faults[0],
      )
    ) {
      throw old.reason
    }
  }
  console.log('Copy link at scan start', {
    before,
    after,
    elapsed,
    oldAxe: old.status,
  })
  expect([before, after]).toEqual([0, 1])
  await expect(copy).toHaveAccessibleName('Copy link')
  await expectNoFault(viewer, 'shared trip')
  const plan = viewer.url().replace(/\?.*$/, '')
  const tripId = plan.split('/').at(-1)!

  /** The hidden field for a file counts too, because a button can open it. */
  const expectNoField = async (page: Page) => {
    const fields = 'input, textarea, select, form, [role=switch]'
    await expect(page.locator('main').locator(fields)).toHaveCount(0)
    await expectNoEdit(page)
  }

  await test.step('Today names each booking and opens nothing to fill in', async () => {
    // At 09:05 in Lisbon, the next stop is Pena Palace. It only has the mark "booked".
    await viewer.clock.setFixedTime(new Date('2027-05-12T08:05:00Z'))
    await viewer.goto(`${plan}/today`)
    const next = viewer.locator('.today-next')
    await expect(next.getByText('Pena Palace')).toBeVisible()
    await expect(next.getByText('Booked.', { exact: true })).toBeVisible()
    await expect(viewer.getByRole('button', { name: SAVE_MAP })).toBeVisible()
    await expectNoField(viewer)
    await expect(viewer.locator('a[href*="/bookings/"]')).toHaveCount(0)
  })

  await test.step('no stop of the day has a control to change it', async () => {
    const stops = viewer.locator('.today-current, .today-list button')
    const count = await stops.count()
    expect(count).toBeGreaterThan(3)
    for (let index = 0; index < count; index += 1) {
      await stops.nth(index).tap()
      const sheet = viewer.getByRole('dialog')
      await expect(sheet).toBeVisible()
      await expectNoField(viewer)
      await expect(sheet.locator('input, [role=switch]')).toHaveCount(0)
      await expect(viewer.locator('a[href*="/bookings/"]')).toHaveCount(0)
      await sheet.getByRole('button', { name: 'Close' }).tap()
      await expect(sheet).toHaveCount(0)
    }
  })

  await test.step('the booking page stays closed for a code or a file', async () => {
    await viewer.goto(`${plan}?sheet=bookings`)
    await viewer.getByText('Flight to Lisbon').tap()
    await expect(viewer.getByText('Code not shared.')).toBeVisible()
    await viewer.goto(`${viewer.url().replace(/\?.*$/, '')}?from=today`)
    await expect(viewer.getByText('Code not shared.')).toBeVisible()
    await expectNoField(viewer)
    await viewer.getByRole('link', { name: 'Back to Today' }).tap()
    await expect(viewer).toHaveURL(`${plan}/today`)
  })

  await test.step('the address for a new booking opens the form only for the planner', async () => {
    const address = (trip: string, stop: string) =>
      `${SITE}/trips/${trip}/bookings/new?from=today&stop=${stop}`
    await planner.goto(address('portugal-sample', 'pena-palace'))
    await expect(planner.getByLabel('Booking code')).toBeVisible()
    await viewer.goto(address(tripId, `${tripId}-pena-palace`))
    await expect(
      viewer.getByRole('heading', { name: 'Booking not found' }),
    ).toBeVisible()
    await expectNoField(viewer)
  })
})

test('the planner opens the own link, with costs and codes', async ({
  page,
}) => {
  const firestore = new Firestore()
  await firestore.connect(page)
  const link = await publish(page, ['Costs', 'Booking codes'])
  await page.goto(link)
  await page.getByRole('button', { name: 'Open trip' }).tap()
  await expect(page.getByText('Shared with you')).toBeVisible()
  await page.getByRole('tab', { name: 'budget' }).tap()
  await expect(page.getByText('This trip has no budget')).toBeVisible()
  await expectNoEdit(page)
  await page.getByRole('tab', { name: 'bookings' }).tap()
  await page.getByText('Flight to Lisbon').tap()
  await expect(page.getByText('EXAMPLE1')).toBeVisible()

  await page.goto(`${SITE}/trips/portugal-sample`)
  await expect(
    page.getByRole('button', { name: 'Edit Portugal Sample' }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add day' })).toBeVisible()
})

test('the group reads the name of the person who has the code', async ({
  browser,
}) => {
  const firestore = new Firestore()
  // Day 1 at 08:00. The next stop is the flight, and it has a code.
  const time = new Date('2027-05-10T07:00:00Z')
  const open = async () => {
    const context = await browser.newContext({ timezoneId: 'Europe/Lisbon' })
    const page = await context.newPage()
    await page.clock.setFixedTime(time)
    await firestore.connect(page)
    return page
  }
  const planner = await open()
  const link = await publish(planner)
  const viewer = await open()
  await viewer.goto(link)
  await viewer.getByRole('button', { name: 'Open trip' }).tap()
  await expect(viewer.getByText('Shared with you')).toBeVisible()
  const plan = viewer.url().replace(/\?.*$/, '')
  const next = viewer.locator('.today-next')
  await viewer.goto(`${plan}/today`)
  await expect(next).toContainText('Booked. Your planner has the code.')

  const field = planner.getByLabel('Your name for the group')
  for (const width of [320, 390]) {
    await planner.setViewportSize({ width, height: 844 })
    const box = (await field.boundingBox())!
    expect(box.height).toBeGreaterThanOrEqual(48)
    expect(box.x + box.width).toBeLessThanOrEqual(width)
  }
  // The tap on the button also leaves the field.
  await field.fill('Ana')
  await planner.getByRole('button', { name: 'Publish changes' }).tap()
  await expect(planner.getByText('no changes since then')).toBeVisible()
  expect(firestore.writes).toBe(2)

  await viewer.goto(plan)
  await viewer.getByRole('button', { name: 'Check now' }).tap()
  await expect(
    viewer.getByText(/^You (see the new|have the latest) version\.$/),
  ).toBeVisible({ timeout: 20_000 })
  await viewer.goto(`${plan}/today`)
  await expect(next).toContainText('Booked. Ana has the code.')
})

test('one tap on Today sends a change to the group, also after a time with no signal', async ({
  browser,
}) => {
  const firestore = new Firestore()
  const context = await browser.newContext({ timezoneId: 'Europe/Lisbon' })
  const planner = await context.newPage()
  // Day 4 at 09:05. The sign-in must be from the same day, or it is over.
  const time = new Date('2027-05-13T08:05:00Z')
  await planner.clock.setFixedTime(time)
  await firestore.connect(planner)
  const link = await publish(planner)
  const viewer = await (await browser.newContext()).newPage()
  await viewer.clock.setFixedTime(time)
  await firestore.connect(viewer)
  await viewer.goto(link)
  await viewer.getByRole('button', { name: 'Open trip' }).tap()
  await expect(viewer.getByText('Shared with you')).toBeVisible()
  const plan = viewer.url().replace(/\?.*$/, '')
  const skipped = (count: number) =>
    test.step(`the group sees ${count} skipped stops`, async () => {
      await viewer.goto(plan)
      await viewer.getByRole('button', { name: 'Check now' }).tap()
      // The page also reads by itself, so the tap can come after the new version.
      await expect(
        viewer.getByText(/^You (see the new|have the latest) version\.$/),
      ).toBeVisible({ timeout: 20_000 })
      await viewer.goto(`${plan}/today`)
      // The first look at Today has nothing to compare with.
      const changes = viewer.getByRole('region', {
        name: 'Changes in the plan',
      })
      if (count > 1) {
        await expect(changes.getByText('Skipped:')).toBeVisible()
        await expect(
          viewer.getByRole('link', { name: 'Open in Maps' }),
        ).toBeInViewport({ ratio: 1 })
        await changes.getByRole('button', { name: 'Seen' }).tap()
      }
      await expect(viewer.locator('.today-next')).toBeVisible()
      await expect(changes).toHaveCount(0)
      await expect(viewer.getByText('Skipped')).toHaveCount(count)
    })

  await planner.goto(`${SITE}/trips/portugal-sample/today`)
  const line = planner.locator('.send-change')
  const bar = planner.locator('.today-bar')
  const old = 'Your group still sees the old plan.'
  const thanks = 'Your group has the new plan.'
  const send = line.getByRole('button', { name: 'Send the change' })
  const skip = planner.getByRole('button', { name: /^Skip/ }).first()
  await expect(skip).toBeVisible()
  await expect(line).toHaveText('')
  await skip.tap()
  await expect(line).toContainText(old)
  await expect(bar.getByRole('status')).toHaveText(`Skipped. ${old}`)
  const buttons = [
    send,
    bar.getByRole('button', { name: 'Undo' }),
    bar.getByRole('button', { name: 'Send' }),
  ]
  for (const width of [320, 390]) {
    await planner.setViewportSize({ width, height: 664 })
    for (const button of buttons) {
      const box = (await button.boundingBox())!
      expect(box.height).toBeGreaterThanOrEqual(48)
      expect(box.width).toBeGreaterThanOrEqual(48)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
    }
  }
  await bar.getByRole('button', { name: 'Send' }).tap()
  await expect(bar).toHaveText(thanks)
  await expect(line).toHaveText('', { timeout: 10_000 })
  await skipped(1)

  await test.step('the change waits for the signal and then goes out', async () => {
    firestore.fault = 'no signal'
    await skip.tap()
    await send.tap()
    await expect(line).toContainText('when it is open and has a signal.')
    firestore.fault = null
    await planner.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect(line).toHaveText(thanks)
    await skipped(2)
  })
})

test('an iPhone gets the steps for the home screen after the trip is open', async ({
  browser,
}) => {
  const firestore = new Firestore()
  const planner = await browser.newPage()
  await firestore.connect(planner)
  const link = await publish(planner)
  const context = await browser.newContext({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  })
  const phone = await context.newPage()
  await firestore.connect(phone)
  await phone.goto(link)
  await expect(phone.getByText('flight mode')).toHaveCount(0)
  await phone.getByRole('button', { name: 'Open trip' }).tap()
  await expect(phone.getByText('Shared with you')).toBeVisible()
  // On the day before the trip, Today gives the same steps below its headline.
  const plan = phone.url().replace(/\?.*$/, '')
  await phone.clock.setFixedTime(new Date('2027-05-09T12:00:00Z'))
  await phone.goto(`${plan}/today`)
  await expect(phone.getByText('The trip starts tomorrow.')).toBeVisible()
  await expect(
    phone.getByText('Keep this trip for flight mode'),
  ).toBeInViewport({ ratio: 1 })
  await phone.goto(plan)
  await phone.getByText('Keep this trip for flight mode').tap()
  await expect(phone.getByText('Add to Home Screen')).toBeVisible()
  await phone.getByRole('button', { name: 'Hide these steps' }).tap()
  await phone.reload()
  await expect(phone.getByRole('button', { name: 'Copy link' })).toBeVisible()
  await expect(phone.getByText('Add to Home Screen')).toHaveCount(0)

  // The steps end here: the app on the home screen starts empty.
  await phone.goto(`${SITE}/s`)
  await phone.getByLabel('Link to the trip').fill(link)
  await phone.getByRole('button', { name: 'Open trip' }).tap()
  await expect(phone.getByText('Shared with you')).toBeVisible()
})

test('the group gets a change, keeps the trip with no signal and loses it after a stop', async ({
  browser,
}) => {
  // Many steps, and WebKit saves slowly on Windows.
  test.setTimeout(180_000)
  const firestore = new Firestore()
  const planner = await browser.newPage()
  await firestore.connect(planner)
  const link = await publish(planner)
  const context = await browser.newContext()
  const viewer = await context.newPage()
  await firestore.connect(viewer)
  await viewer.goto(link)
  await viewer.getByRole('button', { name: 'Open trip' }).tap()
  const title = viewer.getByRole('heading', { level: 1 })
  await expect(title).toHaveText('Portugal Sample')
  await openAllDays(viewer)

  const checkNow = () => viewer.getByRole('button', { name: 'Check now' }).tap()

  await test.step('a change arrives by itself, and the open day stays open', async () => {
    await planner.getByRole('link', { name: 'Back to the trip' }).tap()
    await planner.getByRole('button', { name: 'Edit Portugal Sample' }).tap()
    await planner.getByLabel('Name').fill('Portugal in May')
    await planner.locator('button[type=submit]').tap()
    await planner.getByRole('link', { name: /Not published yet/ }).tap()
    await planner.getByRole('button', { name: 'Publish changes' }).tap()
    await expect(planner.getByText('The trip has no changes')).toBeVisible()

    await viewer.evaluate(() => window.dispatchEvent(new Event('online')))
    // WebKit on Windows needs up to five seconds to save a whole trip.
    await expect(title).toHaveText('Portugal in May', { timeout: 20_000 })
    await expect(
      viewer.getByRole('button', { name: 'Close all days' }),
    ).toBeVisible()
    await expect(viewer.getByText(/Published .* Checked/)).toBeVisible()
  })

  await test.step('a missing share and a busy server keep the copy', async () => {
    for (const [fault, text] of [
      [404, 'This trip is not online.'],
      [429, 'The server cannot answer now.'],
      ['no signal', 'No signal.'],
    ] as const) {
      firestore.fault = fault
      await checkNow()
      await expect(viewer.getByText(text)).toBeVisible()
      await expect(title).toHaveText('Portugal in May')
    }
  })

  await test.step('the trip opens with no signal', async () => {
    await viewer.reload()
    await expect(title).toHaveText('Portugal in May', { timeout: 30_000 })
    await expect(viewer.getByText('Arrive in Lisbon').first()).toBeVisible()
    firestore.fault = null
  })

  await test.step('the phone refuses an older version', async () => {
    const [[id, newest]] = firestore.documents
    firestore.documents.set(id, {
      ...(newest as object),
      v: { integerValue: '1' },
    })
    await checkNow()
    await expect(viewer.getByText('You have the latest version.')).toBeVisible()
    await expect(title).toHaveText('Portugal in May')
    firestore.documents.set(id, newest)
  })

  await test.step('a stop deletes the copy', async () => {
    await planner.getByRole('button', { name: 'Stop sharing…' }).tap()
    await planner.getByRole('button', { name: 'Stop the link now' }).tap()
    await expect(planner.getByText('You stopped this link.')).toBeVisible()
    // The phone also checks by itself, and then the button is gone before a tap.
    await viewer.evaluate(() => window.dispatchEvent(new Event('online')))
    const stopped = viewer.getByRole('heading', {
      name: 'The planner stopped this link',
    })
    await expect(stopped).toBeVisible()
    await viewer.getByRole('link', { name: 'See all trips' }).tap()
    await expect(viewer.getByText('No trips yet.')).toBeVisible()
    await viewer.goto(link)
    await viewer.getByRole('button', { name: 'Open trip' }).tap()
    await expect(stopped).toBeVisible()
  })
})

/** A real server, so that the browser keeps the app through its service worker. */
function realServer() {
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url!, SITE)
    const file = join(site, extname(pathname) ? pathname : 'index.html')
    if (!existsSync(file)) return response.writeHead(404).end()
    const type = TYPES[extname(file)] ?? 'application/octet-stream'
    response.writeHead(200, { 'Content-Type': type }).end(readFileSync(file))
  })
  return {
    async listen(port = 0): Promise<number> {
      server.listen(port, '127.0.0.1')
      await once(server, 'listening')
      return (server.address() as AddressInfo).port
    },
    close(): Promise<unknown> {
      server.closeAllConnections()
      return new Promise((resolve) => server.close(resolve))
    },
  }
}

test('a saved trip opens with no network, and goes away at the next visit after a stop', async ({
  browser,
  browserName,
}) => {
  // With a service worker, WebKit does not show its requests to Playwright.
  test.skip(browserName === 'webkit', 'The made-up Firestore gets no request.')
  test.setTimeout(180_000)
  const firestore = new Firestore()
  const planner = await browser.newPage()
  await firestore.connect(planner)
  const link = await publish(planner)

  const server = realServer()
  const port = await server.listen()
  const origin = `http://127.0.0.1:${port}`
  // Nobody listens at the proxy, so no request can leave this computer.
  const proxy = { server: 'http://127.0.0.1:9', bypass: '127.0.0.1' }
  const context = await browser.newContext({ serviceWorkers: 'allow', proxy })
  const viewer = await context.newPage()
  await firestore.connect(viewer)
  const title = viewer.getByRole('heading', { level: 1 })
  try {
    await viewer.goto(link.replace(SITE, origin))
    await viewer.getByRole('button', { name: 'Open trip' }).tap()
    await expect(title).toHaveText('Portugal Sample', { timeout: 30_000 })
    await viewer.evaluate(async () => {
      await navigator.serviceWorker.ready
    })

    // No server answers now, not even for the files of the app.
    firestore.fault = 'no signal'
    await server.close()
    await viewer.reload()
    await expect(title).toHaveText('Portugal Sample', { timeout: 30_000 })
    await expect(viewer.getByText(/Published .* Checked/)).toBeVisible()
    await expect(viewer.getByText('Arrive in Lisbon').first()).toBeVisible()

    firestore.fault = null
    await planner.getByRole('button', { name: 'Stop sharing…' }).tap()
    await planner.getByRole('button', { name: 'Stop the link now' }).tap()
    await expect(planner.getByText('You stopped this link.')).toBeVisible()
    await server.listen(port)
    await viewer.evaluate(async () => {
      const trip = location.pathname.split('/').at(-1)!
      const cache = `tabiki-map-${trip}:${crypto.randomUUID()}`
      const tiles = await caches.open(cache)
      await tiles.put('/__map/0/0/0', new Response('tile'))
      const stops = [{ name: 'Lisbon Airport' }]
      const map = JSON.stringify({ trip, cache, stops })
      localStorage.setItem(`tabiki:saved-map:${trip}`, map)
    })
    await viewer.goto(origin)
    await expect(viewer.getByText('No trips yet.')).toBeVisible({
      timeout: 30_000,
    })
    // Nothing of the trip stays outside the database either.
    const traces = () =>
      viewer.evaluate(async () =>
        [...Object.entries(localStorage).flat(), ...(await caches.keys())]
          .filter((text) => /shared-|Lisbon/.test(text))
          .join(),
      )
    await expect.poll(traces).toBe('')
  } finally {
    await context.close()
    await server.close()
  }
})

test('a friend saves the map of a shared trip and uses it with no signal', async ({
  browser,
  browserName,
}) => {
  // With a service worker, WebKit does not show its requests to Playwright.
  test.skip(browserName === 'webkit', 'The made-up Firestore gets no request.')
  test.setTimeout(180_000)
  const firestore = new Firestore()
  const planner = await browser.newPage()
  await firestore.connect(planner)
  const link = await publish(planner)

  const server = realServer()
  const origin = `http://127.0.0.1:${await server.listen()}`
  // Nobody listens at the proxy, so no request can leave this computer.
  const proxy = { server: 'http://127.0.0.1:9', bypass: '127.0.0.1' }
  const context = await browser.newContext({
    serviceWorkers: 'allow',
    timezoneId: 'Europe/Lisbon',
    proxy,
  })
  const friend = await context.newPage()
  await serveTiles(friend)
  firestore.hasTiles = true
  await firestore.connect(friend)
  await friend.clock.setFixedTime(new Date('2027-05-12T08:05:00Z'))
  try {
    await friend.goto(link.replace(SITE, origin))
    await friend.getByRole('button', { name: 'Open trip' }).tap()
    await expect(friend.getByText('Shared with you')).toBeVisible()
    const plan = friend.url().replace(/\?.*$/, '')
    const panel = friend.getByRole('dialog', { name: 'Map without a signal' })

    await test.step('the friend sees the size first and saves with one tap', async () => {
      await friend.goto(`${plan}/today`)
      const offer = friend.getByRole('button', { name: SAVE_MAP })
      await offer.tap()
      await expect(panel).toContainText(/About \d+ MB/)
      await panel.getByRole('button', { name: 'Save map', exact: true }).tap()
      await expect(panel).toContainText('Map saved', { timeout: 90_000 })
      await expect(panel).toContainText('Ready for flight mode', {
        timeout: 30_000,
      })
      await panel.getByRole('button', { name: 'Close' }).tap()
      await expect(offer).toHaveCount(0)
    })

    // No server answers now, not even for the files of the app.
    firestore.fault = 'no signal'
    await server.close()
    // Firefox refuses a reload while Playwright holds it offline, so only the
    // browser's own answer changes. The server and the proxy are really gone.
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'onLine', { get: () => false })
      // The map draws its frame also without streets, so count the tiles that it
      // reads. The check of a saved map looks only at the headers.
      const page = Object.assign(window, { savedTiles: 0 })
      const match = Cache.prototype.match
      Cache.prototype.match = async function (key, options) {
        const found = await match.call(this, key, options)
        if (!found || typeof key !== 'string') return found
        if (!key.includes('/__map/')) return found
        const read = found.arrayBuffer.bind(found)
        found.arrayBuffer = () => {
          page.savedTiles += 1
          return read()
        }
        return found
      }
    })
    const savedTiles = () =>
      friend.evaluate(
        () => (window as unknown as { savedTiles: number }).savedTiles,
      )
    const before = firestore.asked.length

    await test.step('Today draws the saved map with no signal', async () => {
      await friend.reload()
      await expect(
        friend.locator('.today-next').getByText('Pena Palace'),
      ).toBeVisible({ timeout: 30_000 })
      await expect(friend.locator('.today-map__canvas--drawn')).toBeVisible({
        timeout: 30_000,
      })
      await expect.poll(savedTiles).toBeGreaterThan(0)
    })

    await test.step('the plan shows the saved map with no signal', async () => {
      await friend.goto(plan)
      await expect(
        friend.getByText('No signal. You see your saved map.'),
      ).toBeVisible({ timeout: 30_000 })
      await expect(
        friend.getByTestId('destination-marker').first(),
      ).toBeVisible()
      await expect(friend.getByText('Arrive in Lisbon').first()).toBeVisible()
      await expect.poll(savedTiles).toBeGreaterThan(0)
      const asked = firestore.asked.slice(before)
      const root = 'https://tiles.openfreemap.org/planet'
      expect(asked.filter((url) => url.startsWith(root))).toEqual([])
    })
  } finally {
    await context.close()
    await server.close()
  }
})
