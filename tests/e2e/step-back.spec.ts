/**
 * Issue 530: a step back closes the top part of the page. It leaves the page only when no
 * part is open. One test stands for each kind of part.
 */
import { expect, test, type Locator, type Page } from '@playwright/test'
import { instantAt } from '@/shared/clock'
import { flightTrip, plannerSeed } from '@test/helpers/flight-trip'
import { installSeededDb } from '@test/helpers/seeded-db'

const PLAN = /portugal-sample\?day=today$/
const TODAY = /portugal-sample\/today$/

test.use({
  viewport: { width: 390, height: 664 },
  hasTouch: true,
  timezoneId: 'Europe/Lisbon',
  serviceWorkers: 'block',
})

const goBack = (page: Page) => page.evaluate(() => history.back())
const press = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' }).tap()
const dialog = (page: Page, name: string) => page.getByRole('dialog', { name })

/** A new address loads a new page, and no guard sees a step to it. So taps lead on. */
test.beforeEach(async ({ page }) => {
  await installSeededDb(page, plannerSeed(flightTrip()))
  await page.clock.install({
    time: instantAt('2027-05-10', '09:00', 'Europe/Lisbon'),
  })
  await page.goto('/trips/portugal-sample/today')
})
const openPlan = async (page: Page) => {
  await page.getByRole('link', { name: 'Plan', exact: true }).tap()
  await expect(page).toHaveURL(PLAN)
}

interface Part {
  readonly on: 'plan' | 'Today' | 'settings'
  readonly open: (page: Page) => Promise<void>
  readonly part: (page: Page) => Locator
}

const PARTS: Readonly<Record<string, Part>> = {
  'the window of a stop': {
    on: 'plan',
    open: (page) => page.locator('[data-item-id="arrive-lisbon"]').tap(),
    part: (page) => dialog(page, 'Arrive in Lisbon on EX101'),
  },
  'a window of the browser': {
    on: 'plan',
    open: (page) => page.locator('.open-day__rename').first().tap(),
    part: (page) => page.locator('dialog[open]'),
  },
  'the menu "Add"': {
    on: 'plan',
    open: (page) => press(page, 'Add to this trip'),
    part: (page) => page.locator('.radial-fab__slice').first(),
  },
  'a window of the whole app': {
    on: 'plan',
    open: async (page) => {
      await press(page, 'Add to this trip')
      await press(page, 'Start a new trip')
    },
    part: (page) => dialog(page, 'New trip'),
  },
  'a window of Today': {
    on: 'Today',
    open: (page) => page.locator('.today-current').first().tap(),
    part: (page) => dialog(page, 'Flight to Lisbon'),
  },
}

for (const [name, { on, open, part }] of Object.entries(PARTS))
  test(`a step back closes only ${name}`, async ({ page }) => {
    await openPlan(page)
    if (on === 'Today')
      await page.getByRole('link', { name: 'Today', exact: true }).tap()
    const address = on === 'Today' ? TODAY : PLAN
    await expect(page).toHaveURL(address)
    // The page must stay the same one, at the same place.
    const list = page.locator('main, [role="tabpanel"]').last()
    await list.evaluate((element) => element.setAttribute('data-same', ''))
    const top = await list.evaluate((element) => element.scrollTop)

    await open(page)
    await expect(part(page)).toBeVisible()
    await goBack(page)
    await expect(part(page)).toBeHidden()
    await page.clock.runFor(1000)
    await expect(page).toHaveURL(address)
    const same = page.locator('[data-same]')
    await expect(same).toHaveCount(1)
    expect(await same.evaluate((element) => element.scrollTop)).toBe(top)

    await goBack(page)
    await expect(page).toHaveURL(on === 'Today' ? PLAN : TODAY)
  })

test('the search closes first, and then the large map gets small', async ({
  page,
}) => {
  await openPlan(page)
  // The map of an open day has no handle, so the day closes first.
  await press(page, 'Close this day')
  const handle = page.getByRole('slider', {
    name: 'Drag to change the height',
  })
  const before = await handle.getAttribute('aria-valuenow')
  await handle.press('ArrowDown')
  await expect(handle).not.toHaveAttribute('aria-valuenow', before!)
  await press(page, 'Find a place')
  const search = page.getByRole('region', { name: 'Find a place' })
  await expect(search).toBeVisible()

  const large = await handle.getAttribute('aria-valuenow')
  await goBack(page)
  await expect(search).toHaveCount(0)
  await expect(handle).toHaveAttribute('aria-valuenow', large!)
  await page.clock.runFor(1000)
  await goBack(page)
  await expect(handle).not.toHaveAttribute('aria-valuenow', large!)
  await expect(page).toHaveURL(PLAN)
  await page.clock.runFor(1000)
  await goBack(page)
  await expect(page).toHaveURL(TODAY)
})

test('the form of a stop keeps typed words, also after two quick steps', async ({
  page,
}) => {
  // Two steps at once can pass the first page of Tabiki, so more pages stand before.
  await openPlan(page)
  await page.getByRole('link', { name: 'Trips', exact: true }).tap()
  await page.locator('[data-trip-id="portugal-sample"]').tap()
  await expect(page).toHaveURL(/portugal-sample$/)
  await page.locator('[data-item-id="arrive-lisbon"]').tap()
  await press(page, 'Edit')
  const form = dialog(page, 'Edit stop')
  const field = form.getByLabel('Name', { exact: true })
  await field.fill('Half a name')
  const question = page.getByRole('group', { name: 'Leave without saving?' })

  // The question, then the window, then the page.
  await goBack(page)
  await expect(question).toBeVisible()
  await page.clock.runFor(1000)
  await goBack(page)
  await expect(question).toHaveCount(0)
  await expect(field).toHaveValue('Half a name')
  await page.clock.runFor(1000)

  // The router alone loses its place here, Chromium at 0 ms and WebKit at 5 ms.
  const place = () => page.evaluate(() => Number(history.state.position))
  const before = await place()
  for (const gap of [0, 5]) {
    await page.evaluate((ms) => {
      history.back()
      if (ms === 0) history.back()
      else setTimeout(() => history.back(), ms)
    }, gap)
    await page.waitForTimeout(1000)
    await expect.poll(place).toBe(before)
    await expect(field).toHaveValue('Half a name')
    await expect(page).toHaveURL(/portugal-sample$/)
  }

  if ((await question.count()) === 0) await goBack(page)
  await page.clock.runFor(1000)
  await question.getByRole('button', { name: 'Leave' }).tap()
  const stop = dialog(page, 'Arrive in Lisbon on EX101')
  await expect(stop).toBeVisible()
  await goBack(page)
  await expect(stop).toHaveCount(0)
  await page.clock.runFor(1000)
  await goBack(page)
  await expect(page).toHaveURL(/4173\/$/)
})

test('the calendar closes before the form of a booking asks', async ({
  page,
}) => {
  await openPlan(page)
  await press(page, 'Add to this trip')
  await press(page, 'Add a booking')
  const name = page.getByLabel('Name', { exact: true })
  await name.fill('Half a booking')
  const calendar = page.locator('.date-field__icon-button').first()
  await calendar.tap()
  await expect(calendar).toHaveAttribute('aria-expanded', 'true')

  await goBack(page)
  await expect(calendar).toHaveAttribute('aria-expanded', 'false')
  const question = page.getByRole('group', { name: 'Leave without saving?' })
  await expect(question).toHaveCount(0)
  await page.clock.runFor(1000)
  await goBack(page)
  await expect(question).toBeVisible()
  await expect(name).toHaveValue('Half a booking')
})

test('a window of the browser keeps typed words after each Escape', async ({
  page,
}) => {
  // Chrome lets a page refuse only once. Then it closes the window by force, also with
  // the back button of Android.
  await openPlan(page)
  await page.locator('.open-day__rename').first().tap()
  const field = page.getByLabel('Name of the day')
  await field.fill('')
  await field.pressSequentially('Half a day')
  for (let press = 0; press < 5; press++) {
    await page.keyboard.press('Escape')
    await page.waitForTimeout(200)
    await expect(field).toBeVisible()
    await expect(field).toHaveValue('Half a day')
  }
})
