/** Issue 476: the same thing has the same shape in each window and on each page. */
import { expect, test, type Page } from '@playwright/test'
import { instantAt } from '@/shared/clock'
import {
  booking,
  fillPhone,
  flight,
  phone,
  trip,
} from '@test/helpers/filled-trip'

const LISBON = 'Europe/Lisbon'
const SIDE = 16
const FIELD = 88

test.use({ ...phone, timezoneId: LISBON, reducedMotion: 'reduce' })
test.describe.configure({ timeout: 90_000 })

test.beforeEach(async ({ page }) => {
  await fillPhone(page)
  await page.clock.setFixedTime(instantAt('2027-05-13', '13:30', LISBON))
})

const tap = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' }).tap()
const openStop = async (page: Page) => {
  await page.goto(trip)
  await page.locator('.open-day__stops button').first().tap()
}

/** Each window with a way to open it, and its main action if it has a form. */
const WINDOWS: readonly {
  readonly name: string
  readonly open: (page: Page) => Promise<void>
  readonly main?: string
}[] = [
  {
    name: 'a new trip',
    main: 'Create trip',
    open: async (page) => {
      await page.goto('/')
      await tap(page, 'Add. New trip or import')
      await tap(page, 'Start a new trip')
    },
  },
  {
    name: 'the words of a day',
    main: 'Save',
    open: async (page) => {
      await page.goto(trip)
      await page.locator('.open-day__notes').tap()
    },
  },
  { name: 'a stop', open: openStop },
  {
    name: 'the form of a stop',
    main: 'Save',
    open: async (page) => {
      await openStop(page)
      await tap(page, 'Edit')
    },
  },
  {
    name: 'a later start',
    main: 'Save new times',
    open: async (page) => {
      await page.goto(`${trip}/today`)
      await tap(page, 'Later')
    },
  },
  {
    name: 'a stop from Today',
    main: 'Add',
    open: async (page) => {
      await page.goto(`${trip}/today`)
      await tap(page, 'Add a stop')
      await page.getByLabel('Name').fill('Ice cream')
      await tap(page, 'Any time')
    },
  },
]

for (const { name, open, main } of WINDOWS) {
  test(`the window of ${name} stands ${SIDE} pixels inside`, async ({
    page,
  }) => {
    await open(page)
    const leaf = page.locator('.paper-window:visible')
    await expect(leaf).toHaveCount(1)
    const view = page.viewportSize()!
    const edges = async () => {
      const box = (await leaf.boundingBox())!
      return [
        box.x,
        view.width - box.x - box.width,
        view.height - box.y - box.height,
      ].map(Math.round)
    }
    await expect.poll(edges).toEqual([SIDE, SIDE, SIDE])

    if (!main) return
    const cancel = (await leaf
      .getByRole('button', { name: 'Cancel', exact: true })
      .boundingBox())!
    const save = (await leaf
      .getByRole('button', { name: main, exact: true })
      .boundingBox())!
    expect(cancel.x).toBeLessThan(save.x)
    expect(cancel.y).toBe(save.y)
    expect(cancel.width).toBe(save.width)
  })
}

test('the fields of two forms have the same distance', async ({ page }) => {
  const distance = async (first: string, second: string) => {
    // Read both positions in one frame while the keyboard moves the window.
    const labels = page.locator(`label[for="${first}"], label[for="${second}"]`)
    await expect(labels).toHaveCount(2)
    return labels.evaluateAll(([start, end]) =>
      Math.round(
        end.getBoundingClientRect().top - start.getBoundingClientRect().top,
      ),
    )
  }
  await page.goto(trip)
  await tap(page, /^Edit Portugal/)
  expect(await distance('trip-start', 'trip-end')).toBe(FIELD)
  await openStop(page)
  await tap(page, 'Edit')
  await page.locator('#stop-notes').scrollIntoViewIfNeeded()
  expect(await distance('stop-name', 'stop-day')).toBe(FIELD)
})

test('only a filled button has bold words', async ({ page }) => {
  for (const path of [trip, `${trip}/today`, '/settings', '/import']) {
    await page.goto(path)
    await expect(page.getByRole('navigation').first()).toBeVisible()
    const wrong = await page
      .locator('main :is(.paper-button, .today-button):visible')
      .evaluateAll((buttons) =>
        buttons
          .filter((button) => {
            const { fontWeight } = getComputedStyle(button)
            const isFilled = button.matches(
              '[data-kind="primary"], .today-button--main',
            )
            return isFilled !== fontWeight >= '600'
          })
          .map((button) => button.textContent),
      )
    expect(wrong, path).toEqual([])
  }
})

test('the form of a booking shows its own stops and keeps Save in sight', async ({
  page,
}) => {
  await page.goto(booking(flight))
  await tap(page, 'Edit')
  const save = page.getByRole('button', { name: 'Save booking' })
  await expect(save).toBeInViewport({ ratio: 1 })
  const stops = page.getByRole('checkbox')
  await expect(stops).toHaveCount(1)
  await expect(stops).toHaveAccessibleName('Added Arrive in Lisbon on EX101')

  // A stop that a person takes off by mistake stays there for a second tap.
  await stops.uncheck()
  await expect(stops).toHaveAccessibleName('Add Arrive in Lisbon on EX101')
  await stops.check()

  await tap(page, 'Choose stops')
  await expect(stops).toHaveCount(40)
  await stops.nth(1).check()
  await tap(page, 'Show only the chosen stops')
  await expect(stops).toHaveCount(2)
  await expect(save).toBeInViewport({ ratio: 1 })
})

test('a new stop shows on a small phone that more fields follow', async ({
  page,
}) => {
  await page.goto(trip)
  await page.getByRole('button', { name: /^Day 1 Mon/ }).click()
  await page.getByRole('button', { name: 'Add stop' }).first().click()
  const form = page.getByRole('dialog', { name: 'New stop' })
  const more = (await form.getByText('More', { exact: true }).boundingBox())!
  const save = (await form
    .getByRole('button', { name: 'Save', exact: true })
    .boundingBox())!
  // The word stands in the middle of its row. The list ends one gap above "Save".
  const GAP = 8
  expect(more.y + more.height / 2 + GAP).toBeLessThanOrEqual(save.y - GAP)
})
