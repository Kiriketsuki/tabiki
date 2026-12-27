import { expect, test, type Page, type Route } from '@playwright/test'
import {
  buildSite,
  importSample,
  serveSite,
  SITE,
} from '@test/helpers/built-site'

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
const ALLOWED = ['Copy link', 'New trip menu']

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
  /** Each address that a page asked for outside the app. */
  readonly asked: string[] = []

  async connect(page: Page): Promise<void> {
    await page.route(/^https:/, (route) => {
      const url = new URL(route.request().url())
      if (url.origin === SITE) return serveSite(route, site)
      this.asked.push(url.href)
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
      return route.abort()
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
      return answer({ fields })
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
    expect(viewer.url()).toMatch(/\/trips\/shared-[0-9a-f]{32}$/)
    const secret = link.split('#')[1]
    expect(firestore.asked.join()).not.toContain(secret)
    await viewer.goBack()
    expect(viewer.url()).not.toContain(secret)
    await viewer.goForward()
  })

  await test.step('the plan and a stop show no edit control', async () => {
    await viewer.getByRole('button', { name: 'Open all days' }).tap()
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
    await expect(viewer.getByText('Booking not found.')).toBeVisible()
    await expectNoEdit(viewer)
  })

  await test.step('Today shows the next stop and no quick change', async () => {
    const plan = viewer.url().replace(/\/bookings.*$/, '')
    await viewer.clock.setFixedTime(new Date('2027-05-10T07:00:00Z'))
    await viewer.goto(`${plan}/today`)
    const stop = viewer.getByRole('heading', { level: 2 }).first()
    await expect(stop).toBeVisible()
    await expectNoEdit(viewer)
    await viewer.locator('.today-current, .today-list button').first().tap()
    await expect(viewer.getByRole('dialog')).toBeVisible()
    await expect(viewer.getByRole('switch')).toHaveCount(0)
    await expectNoEdit(viewer)
  })

  await test.step('the list says that the trip is shared', async () => {
    await viewer.goto(SITE)
    await expect(viewer.getByText('Shared with you')).toBeVisible()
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
