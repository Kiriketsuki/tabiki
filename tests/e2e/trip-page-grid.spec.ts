/** Issue 407: the signs and the fields of the trip page stand in line. */
import { expect, test, type Locator, type Page } from '@playwright/test'
import { instantAt } from '@/shared/clock'
import { isMobile } from '@test/helpers/is-mobile'
import { sampleTrip, seedOf } from '@test/helpers/sample-trip'
import { installSeededDb } from '@test/helpers/seeded-db'

test.use({
  timezoneId: 'Europe/Lisbon',
  viewport: { width: 390, height: 664 },
  hasTouch: true,
  isMobile,
  serviceWorkers: 'block',
})

test.beforeEach(async ({ page }) => {
  await page.route(/^https:/, (route) => route.abort())
  await installSeededDb(page, seedOf(sampleTrip()))
  await page.clock.install({
    time: instantAt('2027-05-01', '13:30', 'Europe/Lisbon'),
  })
  await page.goto('/trips/portugal-sample')
})

async function box(part: Locator) {
  const found = await part.boundingBox()
  if (!found) throw new Error('The part is not in the page')
  return found
}

async function editStop(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: /^Day 2/ }).tap()
  await page.getByRole('button', { name: /Jerónimos Monastery/ }).tap()
  await page.getByRole('button', { name: 'Edit', exact: true }).tap()
  return page.getByRole('dialog', { name: 'Edit stop' })
}

test('the signs at the right end in one line', async ({ page }) => {
  await page.getByRole('button', { name: /^Day 2/ }).tap()
  const signs = [
    page.getByRole('button', { name: 'Find a place' }),
    page.getByRole('button', { name: 'Close this day' }),
    page.getByRole('button', { name: /^Day 3/ }),
  ]
  const ends = await Promise.all(
    signs.map(async (sign) => {
      const { x, width } = await box(sign.locator('svg').last())
      return Math.round(x + width)
    }),
  )
  expect(new Set(ends).size).toBe(1)
  for (const sign of signs) {
    const { width, height } = await box(sign)
    expect(Math.min(width, height)).toBeGreaterThanOrEqual(48)
  }
})

test('the fields of a stop have one space between them', async ({ page }) => {
  const form = await editStop(page)
  const lines = await Promise.all(
    ['Name', 'Day', 'Start'].map((name) =>
      box(form.getByLabel(name, { exact: true })),
    ),
  )
  const [name, day, start] = lines.map(({ y, height }) => y + height)
  expect(Math.abs(start - day - (day - name))).toBeLessThanOrEqual(1)

  // The message still comes after a try to save, and it takes its room only then.
  await form.getByLabel('End', { exact: true }).fill('01:00')
  await form.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(form.locator('#item-time-end-error')).not.toBeEmpty()
})

test.describe('on a narrow phone', () => {
  test.use({ viewport: { width: 320, height: 640 } })

  test('no kind of stop breaks its word', async ({ page }) => {
    const form = await editStop(page)
    const kinds = form.getByRole('group', { name: 'Kind of stop' })
    const buttons = await kinds.getByRole('button').all()
    expect(buttons).toHaveLength(6)
    for (const kind of buttons) {
      const { fits, height } = await kind.evaluate((button) => ({
        fits: button.scrollWidth <= button.clientWidth,
        height: button.clientHeight,
      }))
      expect(fits).toBe(true)
      expect(height).toBeLessThanOrEqual(50)
    }
    const lefts = await Promise.all(
      buttons.map(async (one) => (await box(one)).x),
    )
    expect(new Set(lefts.map(Math.round)).size).toBe(2)
  })
})
