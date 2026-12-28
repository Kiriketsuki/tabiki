import { expect, test, type Locator, type Page } from '@playwright/test'
import { instantAt } from '@/shared/clock'
import { sampleTrip, seedOf } from '@test/helpers/sample-trip'
import { installSeededDb } from '@test/helpers/seeded-db'

// Issue 477: these forms dropped typed words without a question.
const TRIP = '/trips/portugal-sample'

test.use({
  viewport: { width: 390, height: 664 },
  hasTouch: true,
  timezoneId: 'Europe/Lisbon',
})

const press = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' }).tap()
const goBack = (page: Page) => page.evaluate(() => history.back())

interface Form {
  /** On a date of the trip, the app opens Today and not the list. */
  readonly date?: string
  readonly open: (page: Page) => Promise<void>
  readonly field: (page: Page) => Locator
  readonly typed: string
  /** Each way out of the form. */
  readonly ways: readonly ((page: Page) => Promise<void>)[]
  /** What the person sees after "Leave" on the last way. */
  readonly after: (page: Page) => Locator
}

const cancel = (page: Page) => press(page, 'Cancel')
const escape = (page: Page) => page.keyboard.press('Escape')

const FORMS: Readonly<Record<string, Form>> = {
  'new trip': {
    date: '2027-04-01',
    open: async (page) => {
      await page.goto('/')
      await press(page, 'Add. New trip or import')
      await press(page, 'Start a new trip')
    },
    field: (page) => page.getByLabel('Name'),
    typed: 'Half a trip',
    ways: [escape, cancel],
    after: (page) => page.getByRole('region', { name: 'Your trips' }),
  },
  'edit trip': {
    open: async (page) => {
      await page.goto('/')
      await page.goto(TRIP)
      await page.locator('.trip-detail__banner--tappable').tap()
    },
    field: (page) => page.getByLabel('Name', { exact: true }),
    typed: 'Another name',
    ways: [escape, cancel],
    after: (page) => page.getByRole('heading', { name: 'Portugal Sample' }),
  },
  budget: {
    open: async (page) => {
      await page.goto(`${TRIP}?sheet=budget`)
      await page
        .getByRole('tabpanel')
        .getByRole('button', { name: /budget/i })
        .first()
        .tap()
    },
    field: (page) => page.getByLabel('Budget', { exact: true }),
    typed: '1234',
    ways: [
      cancel,
      (page) => page.getByRole('tab', { name: 'Bookings' }).tap(),
      (page) => page.getByRole('tab', { name: 'Plan' }).tap(),
    ],
    after: (page) => page.locator('[data-day-id]').first(),
  },
  'add a stop': {
    open: async (page) => {
      await page.goto(`${TRIP}/today`)
      await press(page, 'Add a stop')
    },
    field: (page) => page.getByLabel('Name', { exact: true }),
    typed: 'Coffee',
    ways: [escape, (page) => press(page, 'Close'), cancel],
    after: (page) => page.locator('.today-next'),
  },
  'booking code': {
    open: async (page) => {
      await page.goto(`${TRIP}/today`)
      await page
        .getByRole('link', { name: 'Booked. Add the code or the ticket.' })
        .tap()
    },
    field: (page) => page.getByLabel('Booking code'),
    typed: 'HALF1',
    ways: [
      (page) => page.getByRole('link', { name: 'Settings' }).tap(),
      (page) => page.getByRole('link', { name: 'Back to Today' }).tap(),
    ],
    after: (page) => page.locator('.today-next'),
  },
}

for (const [name, form] of Object.entries(FORMS))
  test(`the form "${name}" asks before it drops typed words`, async ({
    page,
  }) => {
    await installSeededDb(page, seedOf(sampleTrip()))
    // The next stop, Pena Palace, has the mark "booked" and no code.
    await page.clock.install({
      time: instantAt(form.date ?? '2027-05-12', '09:05', 'Europe/Lisbon'),
    })
    const question = page.getByRole('group', { name: 'Leave without saving?' })
    await form.open(page)
    const field = form.field(page)
    await field.fill(form.typed)

    for (const leave of form.ways) {
      await leave(page)
      await expect(question).toBeInViewport({ ratio: 1 })
      await question.getByRole('button', { name: 'Keep writing' }).tap()
      await expect(question).toHaveCount(0)
      await expect(field).toHaveValue(form.typed)
    }

    await form.ways.at(-1)!(page)
    await page.clock.runFor(600)
    await question.getByRole('button', { name: 'Leave' }).tap()
    await expect(form.after(page)).toBeVisible()
    await expect(field).toHaveCount(0)

    // Without a word, the form closes at once.
    await form.open(page)
    await expect(form.field(page)).toBeVisible()
    await form.ways.at(-1)!(page)
    await expect(form.field(page)).toHaveCount(0)
  })

test('a step back asks in the form of the budget', async ({ page }) => {
  await installSeededDb(page, seedOf(sampleTrip()))
  await page.goto('/')
  await page.locator('[data-trip-id="portugal-sample"]').tap()
  await page.getByRole('tab', { name: 'Budget' }).tap()
  await page
    .getByRole('tabpanel')
    .getByRole('button', { name: /budget/i })
    .first()
    .tap()
  const field = FORMS.budget.field(page)
  await field.fill('1234')
  await goBack(page)
  const question = page.getByRole('group', { name: 'Leave without saving?' })
  await expect(question).toBeVisible()
  await goBack(page)
  await expect(question).toHaveCount(0)
  await expect(field).toHaveValue('1234')
})
