import { expect, test, type Page } from '@playwright/test'
import { instantAt } from '@/shared/clock'
import {
  importSample,
  stubNetwork,
  type ChangeFile,
} from '@test/helpers/real-database'
import { isMobile } from '@test/helpers/is-mobile'

// These tests use the real database of the app, because undo depends on it.

const LISBON = 'Europe/Lisbon'
const TODAY = '/trips/portugal-sample/today'

test.use({
  timezoneId: LISBON,
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile,
  serviceWorkers: 'block',
})

async function openDay4(
  page: Page,
  time = '10:50',
  change?: ChangeFile,
): Promise<void> {
  await stubNetwork(page)
  await importSample(page, change)
  await page.clock.install({ time: instantAt('2027-05-13', time, LISBON) })
  await page.goto(TODAY)
  await expect(page.locator('.today__day')).toHaveText('Day 4 of 7, Thu 13 May')
}

const tap = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' }).tap()
const row = (page: Page, name: string) =>
  page.locator('.today__body .today-row', { hasText: name })
const sheet = (page: Page, name: string) => page.getByRole('dialog', { name })
const clock = (page: Page) => page.locator('.today-next__clock')
const bar = (page: Page) => page.locator('.today-bar')

test('two taps move the tram by 30 minutes, and undo works after a restart', async ({
  page,
}) => {
  await openDay4(page)
  await tap(page, 'Later')
  const move = sheet(page, 'Tram ride through Alfama')
  await expect(move.locator('.today-change')).toHaveText([
    /Tram ride through Alfama\s*11:00 to 11:30/,
    /Lunch in Alfama\s*12:00 to 12:30/,
    /Oceanário de Lisboa, fixed\s*14:00 stays/,
  ])
  await tap(page, 'Save new times')

  await expect(move).toHaveCount(0)
  await expect(bar(page)).toContainText('Saved. 2 stops moved.')
  await expect(clock(page)).toHaveText('11:30')
  await expect(row(page, 'Lunch in Alfama')).toContainText('12:30')

  await page.reload()
  await expect(clock(page)).toHaveText('11:30')
  await expect(
    page.getByText('Last change: Tram ride through Alfama 30 min later.'),
  ).toBeVisible()
  await tap(page, 'Undo')
  await expect(clock(page)).toHaveText('11:00')
  await expect(row(page, 'Lunch in Alfama')).toContainText('12:00')
  await expect(page.getByText(/^Last change/)).toHaveCount(0)
})

test('the preview shows the clash at 1 hour, and one tap solves it', async ({
  page,
}) => {
  await openDay4(page)
  await tap(page, 'Later')
  await tap(page, '1 h')
  await expect(page.getByRole('alert')).toHaveText(
    'You reach Oceanário de Lisboa about 30 min late. Its time is fixed.',
  )
  await expect(page.getByRole('button', { name: 'Save anyway' })).toBeVisible()
  await tap(page, 'Skip Lunch in Alfama')

  await expect(bar(page)).toContainText('Saved. 1 stop moved, 1 skipped.')
  await expect(clock(page)).toHaveText('12:00')
  await expect(row(page, 'Lunch in Alfama')).toContainText('Skipped')
  await tap(page, 'Undo')
  await expect(clock(page)).toHaveText('11:00')
  await expect(row(page, 'Lunch in Alfama')).not.toContainText('Skipped')
})

test('one tap skips a stop, and it stays visible here and in the plan', async ({
  page,
}) => {
  await openDay4(page)
  await tap(page, 'Skip')
  await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText(
    'Lunch in Alfama',
  )
  await expect(bar(page)).toContainText('Skipped.')
  await expect(row(page, 'Tram ride')).toContainText('Skipped')

  await page.getByRole('link', { name: 'Plan' }).tap()
  const inPlan = page.locator('[data-item-id="tram-ride"]')
  await expect(inPlan).toContainText('Skipped')
  await page.goBack()
  await row(page, 'Tram ride').tap()
  await tap(page, 'Put back')
  await expect(clock(page)).toHaveText('11:00')
})

test('a skipped booking still stands, and Undo waits for the next tap', async ({
  page,
}) => {
  await openDay4(page, '13:20')
  await tap(page, 'Skip')
  await expect(bar(page)).toContainText('Skipped. The booking still stands.')
  await page.clock.fastForward(60_000)
  await expect(bar(page).getByRole('button', { name: 'Undo' })).toBeVisible()
  await page.locator('.today__day').tap()
  await expect(bar(page)).toHaveCount(0)
  await expect(
    page.getByText('Last change: Oceanário de Lisboa skipped.'),
  ).toBeVisible()
})

test('the bar of another change goes after ten seconds', async ({ page }) => {
  await openDay4(page)
  await tap(page, 'Later')
  await tap(page, 'Save new times')
  await expect(bar(page)).toContainText('Saved. 2 stops moved.')
  await page.clock.fastForward(10_500)
  await expect(bar(page)).toHaveCount(0)
})

test('a stop that runs can take longer', async ({ page }) => {
  await openDay4(page, '11:05')
  await expect(page.getByText('Now, since 11:00')).toBeVisible()
  await tap(page, 'Stay longer')
  await expect(page.locator('.today-change').first()).toHaveText(
    /Tram ride through Alfama, end\s*11:40 to 12:10/,
  )
  await tap(page, 'Save new times')
  await expect(page.getByText('to 12:10')).toBeVisible()
  await expect(clock(page)).toHaveText('11:00')
})

test('a stop can go behind another stop', async ({ page }) => {
  await openDay4(page)
  await tap(page, 'Later')
  await tap(page, 'After another stop')
  await tap(page, /Buy hand-painted tiles/)
  await expect(page.locator('.today-change').first()).toHaveText(
    /Tram ride through Alfama\s*11:00 to 18:30/,
  )
  await tap(page, 'Save new times')
  await expect(clock(page)).toHaveText('12:00')
  await expect(row(page, 'Tram ride')).toContainText('18:30')
})

test('the switch Fixed time decides whether a stop can move', async ({
  page,
}) => {
  await openDay4(page)
  await row(page, 'Lunch in Alfama').tap()
  const isFixed = page.getByRole('switch', { name: /Fixed time/ })
  await expect(isFixed).toHaveAttribute('aria-checked', 'false')
  await isFixed.tap()
  await expect(row(page, 'Lunch in Alfama')).toContainText('Fixed')
  await expect(sheet(page, 'Lunch in Alfama')).toHaveCount(0)
  await tap(page, 'Later')
  await expect(page.getByRole('alert')).toContainText(
    'You reach Lunch in Alfama about 30 min late.',
  )
})

test('undo refuses after an edit in the plan', async ({ page }) => {
  await openDay4(page)
  await tap(page, 'Later')
  await tap(page, 'Save new times')
  await expect(clock(page)).toHaveText('11:30')

  await page.getByRole('link', { name: 'Plan' }).tap()
  await page.locator('[data-item-id="tram-ride"]').tap()
  await tap(page, 'Edit')
  await page.locator('label:text-is("Name") + input').fill('Tram 28')
  await tap(page, 'Save')
  await expect(page.locator('[data-item-id="tram-ride"]')).toContainText(
    'Tram 28',
  )
  await page.goto(TODAY)
  await tap(page, 'Undo')
  await expect(bar(page)).toContainText(
    'The plan changed after this. Undo is not possible.',
  )
  await expect(clock(page)).toHaveText('11:30')
})

test('a stop gets the time and the place that it lacks', async ({ page }) => {
  await openDay4(page, '18:10', (name, text) =>
    name === 'day-4.trkip'
      ? text
          .replace(/ {2}- id: last-dinner-lisbon[\s\S]*?(?=\n---)/, '')
          .replace(
            /(- id: tile-shop\n.*\n.*\n)[\s\S]*?(?= {4}cost:)/,
            '$1    duration: 45\n',
          )
      : text,
  )
  await expect(page.getByText('No place saved.')).toBeVisible()
  await tap(page, 'Add time or place')
  await page.getByLabel('Time').fill('19:15')
  await page.getByLabel('Place or address').fill('Rua do Exemplo 9')
  await tap(page, 'Save')
  await expect(clock(page)).toHaveText('19:15')
  await expect(page.getByText('Rua do Exemplo 9')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Open in Maps' })).toBeVisible()
})

test('all buttons of a stop share the rows at 360 px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await openDay4(page, '10:50', (name, text) =>
    name === 'day-4.trkip' ? `${text.trimEnd()}\nTicket order 4711\n` : text,
  )
  const tops = await Promise.all(
    ['Later', 'Skip', 'Notes for today'].map(async (name) => {
      const box = await page
        .getByRole('button', { name, exact: true })
        .boundingBox()
      expect(box?.height).toBeGreaterThanOrEqual(44)
      expect(box?.width).toBeGreaterThanOrEqual(44)
      return box?.y
    }),
  )
  expect(new Set(tops).size).toBe(1)
})
