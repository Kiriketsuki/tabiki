import { expect, test, type Page } from '@playwright/test'
import { flightTrip, plannerSeed } from '@test/helpers/flight-trip'
import { installSeededDb, readSeededTables } from '@test/helpers/seeded-db'

// Issue 474: one tap deleted a booking with its code and its files for good.
const TRIP = '/trips/portugal-sample'
const FLIGHT = 'sample-flight-out'

test.use({ viewport: { width: 390, height: 664 }, hasTouch: true })

const group = (page: Page, name: string) => page.getByRole('group', { name })
const count = async (page: Page, table: 'bookings' | 'booking_attachments') =>
  (await readSeededTables(page))[table].filter((row) =>
    [row['id'], row['booking_id']].includes(FLIGHT),
  ).length

/**
 * Finds a point on "Delete booking" with the page at its end. The page grows while it
 * opens. A point from before that can lie on the bar below, and the taps then miss.
 */
async function placeOfDelete(page: Page, part: number) {
  const start = page.getByRole('button', { name: 'Delete booking' })
  await expect(page.locator('[data-file-row]')).toBeVisible()
  let point = { x: 0, y: 0 }
  await expect(async () => {
    await page
      .locator('.booking-page')
      .evaluate((element) => element.scrollIntoView({ block: 'end' }))
    const box = (await start.boundingBox())!
    point = { x: box.x + box.width * part, y: box.y + box.height / 2 }
    const isHit = await start.evaluate(
      (button, { x, y }) => button.contains(document.elementFromPoint(x, y)),
      point,
    )
    expect(isHit).toBe(true)
  }).toPass()
  return point
}

test.beforeEach(async ({ page }) => {
  await installSeededDb(page, plannerSeed(flightTrip()))
  await page.goto(`${TRIP}?sheet=bookings`)
  await page.getByRole('button', { name: /Flight to Lisbon/ }).tap()
  await expect(page).toHaveURL(new RegExp(`${FLIGHT}$`))
})

test('"Delete booking" asks first and names the files', async ({ page }) => {
  const start = page.getByRole('button', { name: 'Delete booking' })
  const question = group(page, 'Delete this booking?')
  const keep = question.getByRole('button', { name: 'Keep booking' })
  await start.tap()
  await expect(question).toContainText('This also deletes ticket.pdf.')
  await expect(question).toContainText('You cannot undo this.')
  await expect(question).toBeInViewport({ ratio: 1 })
  await expect(keep).toBeFocused()

  // Each safe way closes only the question.
  await page.keyboard.press('Enter')
  await expect(question).toHaveCount(0)
  await expect(start).toBeFocused()
  await start.tap()
  await page.keyboard.press('Escape')
  await expect(question).toHaveCount(0)
  await start.tap()
  await page.evaluate(() => history.back())
  await expect(question).toHaveCount(0)
  await expect(page).toHaveURL(new RegExp(`${FLIGHT}$`))
  expect(await count(page, 'bookings')).toBe(1)

  await start.tap()
  await question.getByRole('button', { name: 'Delete booking' }).tap()
  await expect(page).toHaveURL(/sheet=bookings$/)
  expect(await count(page, 'bookings')).toBe(0)
})

/** Let the real file row take its place only after the question opens. */
async function askBeforeFiles(page: Page) {
  const hold = await page.addStyleTag({
    content: '[data-file-row] { display: none !important }',
  })
  const row = page.locator('[data-file-row]')
  await expect(row).toBeAttached()
  await page.getByRole('button', { name: 'Delete booking' }).tap()
  const question = group(page, 'Delete this booking?')
  await expect(question).toBeInViewport({ ratio: 1 })
  await expect(row).toBeHidden()
  const showFiles = async () => {
    await hold.evaluate((style) => {
      style.parentNode?.removeChild(style)
    })
    await expect(row).toBeVisible()
  }
  return { question, showFiles }
}

test('the whole question stays in sight when the file arrives', async ({
  page,
  browserName,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const { question, showFiles } = await askBeforeFiles(page)
  await showFiles()
  try {
    await expect(question).toBeInViewport({ ratio: 1 })
  } finally {
    await page.screenshot({ path: `pictures/late-file-${browserName}.png` })
  }
  await expect(
    question.getByRole('button', { name: 'Keep booking' }),
  ).toBeFocused()
})

test('a person can scroll away from the question before the file arrives', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 480 })
  const { question, showFiles } = await askBeforeFiles(page)
  const back = page.getByRole('link', { name: 'Back to bookings' })
  await page.getByRole('main').evaluate((main) => main.scrollTo(0, 0))
  await expect(back).toBeInViewport({ ratio: 1 })
  await showFiles()
  await expect(question).not.toBeInViewport()
  await expect(back).toBeInViewport({ ratio: 1 })
})

// The page can scroll under the finger, so each place of the button counts.
for (const part of [0.2, 0.5, 0.8])
  test(`two quick taps at ${part} of "Delete booking" delete nothing`, async ({
    page,
  }) => {
    const { x, y } = await placeOfDelete(page, part)
    await page.touchscreen.tap(x, y)
    await page.touchscreen.tap(x, y)
    await page.waitForTimeout(700)
    await expect(page).toHaveURL(new RegExp(`${FLIGHT}$`))
    expect(await count(page, 'bookings')).toBe(1)
  })

test('"Delete" at a file asks first', async ({ page }) => {
  const row = page.locator('[data-file-row]')
  await row.getByRole('button', { name: 'Delete' }).tap()
  const question = group(page, 'Delete ticket.pdf?')
  await expect(
    question.getByRole('button', { name: 'Keep file' }),
  ).toBeFocused()
  await page.evaluate(() => history.back())
  await expect(question).toHaveCount(0)
  await expect(page).toHaveURL(new RegExp(`${FLIGHT}$`))
  expect(await count(page, 'booking_attachments')).toBe(1)

  await row.getByRole('button', { name: 'Delete' }).tap()
  await question.getByRole('button', { name: 'Delete file' }).tap()
  await expect(page.getByText('No files yet.')).toBeVisible()
  expect(await count(page, 'booking_attachments')).toBe(0)
})
