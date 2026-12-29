import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  importSample,
  openStoredDatabase,
  stubNetwork,
} from '@test/helpers/real-database'
import { isMobile } from '@test/helpers/is-mobile'

const TODAY = /\/trips\/portugal-sample\/today$/
const HOUR = 3_600_000

test.use({
  timezoneId: 'Asia/Singapore',
  viewport: { width: 360, height: 640 },
  hasTouch: true,
  isMobile,
  serviceWorkers: 'block',
})

const tap = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true }).tap()
const band = (page: Page) => page.getByRole('region', { name: 'Test day' })
const sheet = (page: Page) =>
  page.getByRole('dialog', { name: 'Test a travel day' })
const closed = async (page: Page) => ((await sheet(page).count()) ? 0 : 1)
const clock = (page: Page) => page.locator('.today-next__clock')
const todayTab = (page: Page) =>
  page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'Today' })

/** The trip was in May. The real day is in December. */
async function openSettings(page: Page): Promise<void> {
  await stubNetwork(page)
  await importSample(page)
  await page.clock.install({ time: new Date('2027-12-01T04:00:00Z') })
  await page.goto('/settings')
  await expect(todayTab(page)).toHaveCount(0)
}

async function startTest(page: Page, day: string, time: string): Promise<void> {
  await tap(page, 'Choose a day')
  await sheet(page).getByLabel('Day', { exact: true }).selectOption(day)
  await sheet(page).getByLabel('Time').fill(time)
  await tap(page, 'Start the test')
  await expect(page).toHaveURL(TODAY)
}

test('a past trip shows a chosen day, and one tap ends the test', async ({
  page,
}) => {
  await openSettings(page)
  await startTest(page, '2027-05-14', '13:05')
  await expect(band(page)).toContainText('Test: Fri 14 May, 13:05')
  await expect(clock(page)).toHaveText('13:30')
  await expect(page.locator('.today-next__label')).toHaveText('Next, in 25 min')

  await tap(page, 'End')
  await expect(band(page)).toHaveCount(0)
  await expect(page.getByText('The trip is over.')).toBeVisible()
  await expect(todayTab(page)).toHaveCount(0)
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('one tap on the page of a past trip opens the Today screen', async ({
  page,
}) => {
  await openSettings(page)
  await page.goto('/trips/portugal-sample')
  const button = page.getByRole('button', { name: 'Try the Today screen' })
  // The days of the plan come first.
  const lastDay = await page.getByText('Day 7', { exact: true }).boundingBox()
  const line = await button.boundingBox()
  expect(line?.y).toBeGreaterThan(lastDay?.y ?? 0)
  await button.tap()
  await expect(page).toHaveURL(TODAY)
  await expect(band(page)).toContainText('Test: Mon 10 May, 09:00')
  await expect(page.locator('.today-next')).toBeVisible()

  // The trip runs during the test, so its page does not offer it again.
  await page.getByRole('link', { name: 'Plan' }).tap()
  await expect(page.getByText('Day 1', { exact: true })).toBeVisible()
  await expect(button).toHaveCount(0)
  await tap(page, 'End')
  await expect(button).toBeVisible()
})

test('the band covers neither the trip name nor the notice of no signal', async ({
  page,
  context,
}) => {
  await openSettings(page)
  await startTest(page, '2027-05-14', '13:05')
  const top = async (target: Locator, tapTarget = target) => {
    await expect(target).toBeInViewport({ ratio: 1 })
    await expect
      .poll(async () => {
        const box = await target.boundingBox()
        if (!box) return false
        return tapTarget.evaluate((element, { x, y, width, height }) => {
          const hit = document.elementFromPoint(x + width / 2, y + height / 2)
          return element.contains(hit)
        }, box)
      })
      .toBe(true)
    return (await target.boundingBox())!.y
  }
  const bandEnd = async () => {
    const box = (await band(page).boundingBox())!
    return box.y + box.height
  }

  await page.getByRole('link', { name: 'Plan' }).tap()
  // The name is a heading. A separate button takes the tap on its text.
  const name = page.getByText('Portugal Sample', { exact: true })
  const edit = page.getByRole('button', {
    name: 'Edit Portugal Sample',
    exact: true,
  })
  expect(await top(name, edit)).toBeGreaterThanOrEqual(await bandEnd())
  expect(await top(edit)).toBeGreaterThanOrEqual(await bandEnd())
  await todayTab(page).tap()
  await context.setOffline(true)
  const notice = await top(
    page.getByText('No signal. Tabiki saves everything').first(),
  )
  expect(notice).toBeGreaterThanOrEqual(await bandEnd())
  expect(await top(page.getByText('Day 5 of 7').first())).toBeGreaterThan(
    notice,
  )
})

test('the band is on every screen, also after a restart', async ({ page }) => {
  await openSettings(page)
  await startTest(page, '2027-05-14', '13:05')
  for (const path of [
    '/',
    '/settings',
    '/import',
    '/trips/portugal-sample',
    '/trips/portugal-sample/bookings/sample-hotel-porto',
  ]) {
    await page.goto(path)
    await expect(band(page)).toContainText('Test: Fri 14 May, 13:0')
    await expect(band(page)).toBeInViewport({ ratio: 1 })
    // The app looks for the active trip after the page has its own data.
    await expect(todayTab(page)).toBeInViewport({ ratio: 1, timeout: 15_000 })
  }
})

test('the test ends after 24 hours in an open app', async ({ page }) => {
  await openSettings(page)
  await startTest(page, '2027-05-14', '13:05')
  await page.clock.fastForward(23 * HOUR)
  await expect(band(page)).toContainText('Test: Sat 15 May')
  await page.clock.fastForward(HOUR + 60_000)
  await expect(band(page)).toHaveCount(0)
  await expect(todayTab(page)).toHaveCount(0)
})

test('the jump replays all seven days', async ({ page }) => {
  test.slow()
  await openSettings(page)
  await startTest(page, '2027-05-09', '12:00')
  const days = new Set<string>()
  for (;;) {
    await tap(page, 'Change')
    await tap(page, 'Jump to the next stop')
    const end = sheet(page).getByText('This trip has no later stop.')
    await expect
      .poll(async () => (await end.count()) + (await closed(page)), {
        timeout: 15_000,
      })
      .toBe(1)
    if ((await end.count()) > 0) break
    await expect(page.locator('.today-next__label')).toContainText('Now')
    days.add((await band(page).locator('p').innerText()).split(',')[0])
  }
  expect([...days]).toEqual([
    'Test: Sun 9 May',
    'Test: Mon 10 May',
    'Test: Tue 11 May',
    'Test: Wed 12 May',
    'Test: Thu 13 May',
    'Test: Fri 14 May',
    'Test: Sat 15 May',
    'Test: Sun 16 May',
  ])
})

for (const { answer, name, start } of [
  { answer: 'Put the plan back', name: 'the old plan', start: '11:00' },
  { answer: 'Keep the changes', name: 'the new plan', start: '11:15' },
]) {
  test(`${answer} leaves ${name}, and the real day offers no undo`, async ({
    page,
  }, testInfo) => {
    await openSettings(page)
    await startTest(page, '2027-05-13', '10:48')
    await expect(clock(page)).toHaveText('11:00')
    await tap(page, 'Later')
    await page.getByRole('button', { name: '15 min', exact: true }).tap()
    await tap(page, 'Save new times')
    await expect(clock(page)).toHaveText('11:15')

    // The question waits for an answer, also after a restart.
    await tap(page, 'End')
    await page.getByRole('button', { name: 'Close' }).tap()
    await page.reload()
    await expect(band(page)).toContainText('The test changed your plan.')
    await tap(page, 'Choose')
    await tap(page, answer)
    await expect(band(page)).toHaveCount(0)
    await expect(page.getByRole('dialog')).toHaveCount(0)

    const database = await openStoredDatabase(page, testInfo.outputPath('a.db'))
    const stop = database
      .prepare("SELECT time_start FROM items WHERE id = 'tram-ride'")
      .get()
    const saved = database.prepare('SELECT * FROM plan_snapshots').all()
    database.close()
    expect(stop?.['time_start']).toBe(start)
    expect(saved).toEqual([])
  })
}

test('the plus button adds a stop at the test time, and the old plan drops it', async ({
  page,
}, testInfo) => {
  await openSettings(page)
  await startTest(page, '2027-05-13', '10:48')
  await tap(page, 'Add a stop')
  await page.getByRole('dialog').getByLabel('Name').fill('Pharmacy')
  await tap(page, 'Add and save new times')
  await expect(clock(page)).toHaveText('10:50')
  await expect(page.getByRole('heading', { name: 'Pharmacy' })).toBeVisible()

  await tap(page, 'End')
  await tap(page, 'Put the plan back')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const database = await openStoredDatabase(page, testInfo.outputPath('c.db'))
  const added = database
    .prepare("SELECT id FROM items WHERE name = 'Pharmacy'")
    .all()
  const tram = database
    .prepare("SELECT time_start FROM items WHERE id = 'tram-ride'")
    .get()
  database.close()
  expect(added).toEqual([])
  expect(tram?.['time_start']).toBe('11:00')
})

test('a new trip during a test keeps the real date', async ({
  page,
}, testInfo) => {
  await openSettings(page)
  await startTest(page, '2027-05-14', '13:05')
  await page.goto('/settings')
  await page.getByRole('button', { name: 'New trip or import' }).tap()
  await page.getByRole('button', { name: 'Start a new trip' }).tap()
  const form = page.getByRole('dialog')
  await form.getByLabel('Name').fill('Weekend in Porto')
  for (const [index, date] of ['2028-02-01', '2028-02-03'].entries()) {
    const field = form.getByTestId('date-field-input').nth(index)
    await field.fill(date)
    await field.press('Tab')
  }
  await form.getByRole('button', { name: /create/i }).tap()
  await page.waitForURL(/\/trips\/(?!portugal)/)

  const database = await openStoredDatabase(page, testInfo.outputPath('b.db'))
  const trip = database
    .prepare("SELECT created_at FROM trips WHERE name = 'Weekend in Porto'")
    .get()
  database.close()
  expect(trip?.['created_at']).toMatch(/^2027-12-01T/)
})

test('a booking made during a test keeps the real time of the stop', async ({
  page,
}, testInfo) => {
  await openSettings(page)
  await startTest(page, '2027-05-12', '09:05')
  // The screen now shows Pena Palace later than the plan says.
  await tap(page, 'Later')
  await tap(page, 'Save new times')
  await page
    .getByRole('link', { name: 'Booked. Add the code or the ticket.' })
    .tap()
  await page.getByLabel('Booking code').fill('MADEUP7')
  await tap(page, 'Save code')
  await expect(page.getByText('MADEUP7')).toBeVisible()
  await page.getByRole('link', { name: 'Back to Today' }).tap()

  await tap(page, 'End')
  await tap(page, 'Put the plan back')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const database = await openStoredDatabase(page, testInfo.outputPath('b.db'))
  const booking = database
    .prepare('SELECT date_start FROM bookings WHERE confirmation_code = ?')
    .get('MADEUP7')
  database.close()
  expect(booking?.['date_start']).toBe('2027-05-12T10:00')
})
