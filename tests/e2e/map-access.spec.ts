import { expect, test, type Locator, type Page } from '@playwright/test'
import { isPoint } from '@/shared/point'
import { fillPhone, phone, trip } from '@test/helpers/filled-trip'
import { PLACE_SERVER } from '@test/helpers/place-server'
import { sampleTrip } from '@test/helpers/sample-trip'

test.use({ ...phone, reducedMotion: 'reduce' })
test.describe.configure({ timeout: 60_000 })

const search = (page: Page) =>
  page.getByRole('region', { name: 'Find a place' })
const find = (page: Page) => page.getByRole('button', { name: 'Find a place' })

async function expectFocusInView(choice: Locator) {
  await expect(choice).toBeFocused()
  await expectMiddleInView(choice)
}

async function expectMiddleInView(choice: Locator) {
  await expect
    .poll(() =>
      choice.evaluate((button) => {
        const box = button.getBoundingClientRect()
        return button.contains(
          document.elementFromPoint(
            box.x + box.width / 2,
            box.y + box.height / 2,
          ),
        )
      }),
    )
    .toBe(true)
}

test('the map keeps the focus in sight when the text grows', async ({
  page,
}) => {
  await fillPhone(page)
  await page.clock.setFixedTime(new Date('2027-05-13T12:30:00Z'))
  await page.goto(trip)
  await find(page).press('Enter')
  const busy = search(page).getByRole('button', {
    name: 'Busy areas',
    exact: true,
  })
  await expect(busy).toBeEnabled()
  await busy.press('Enter')
  const places = search(page).getByRole('button', { name: 'Places to find' })
  await expect(places).toBeVisible()
  for (const size of [200, 312]) {
    await page.setViewportSize({ width: 320, height: 568 })
    await page.evaluate((n) => {
      document.documentElement.style.fontSize = n + '%'
    }, size)
    await expectFocusInView(busy)
    await page.setViewportSize({ width: 568, height: 320 })
    await expectFocusInView(busy)
  }
  await page.setViewportSize({ width: 320, height: 568 })
  await expectFocusInView(busy)
  await places.focus()
  await expectFocusInView(places)
  await page.keyboard.press('Escape')
  await expectFocusInView(find(page))
  const first = page.locator('.open-day__stops button').first()
  await first.focus()
  await expect(first).toBeFocused()
  await expectMiddleInView(first.locator('.stop__start'))
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(first).toBeFocused()
})

for (const [width, height, size] of [
  [320, 568, 312],
  [390, 844, 312],
  [664, 320, 100],
] as const) {
  test(`the keys show the map and the start of a stop at ${width} by ${height}`, async ({
    page,
  }) => {
    await fillPhone(page)
    await page.setViewportSize({ width, height })
    await page.addInitScript((n) => {
      document.addEventListener('DOMContentLoaded', () => {
        document.documentElement.style.fontSize = n + '%'
      })
    }, size)
    await page.clock.setFixedTime(new Date('2027-05-16T12:00:00Z'))
    await page.goto(trip)
    const day = page.locator('.open-day')
    const map = day.locator('canvas')
    await expect(map).toBeVisible()
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    await day.getByRole('button', { name: 'Close this day' }).press('Tab')
    const title = day
      .getByRole('heading', { level: 2 })
      .getByRole('button', { name: /Fly home/ })
    await expect(title).toBeFocused()
    // When the name fits the list, the date must leave both lines in view.
    await expect
      .poll(() =>
        title.evaluate((el) => {
          const box = el.getBoundingClientRect()
          const panel = el.closest('[role="tabpanel"]')!
          const shows = (y: number) =>
            el.contains(document.elementFromPoint(box.x + box.width / 2, y))
          return (
            shows(box.top + 2) &&
            (box.height > panel.clientHeight || shows(box.bottom - 2))
          )
        }),
      )
      .toBe(true)
    await page.keyboard.press('Tab')
    await expectFocusInView(day.getByRole('button', { name: 'Add stop' }))
    await page.keyboard.press('Tab')
    await expectFocusInView(day.getByRole('button', { name: 'Sample day' }))
    await page.keyboard.press('Tab')
    await expect(map).toBeFocused()
    // The outer edge of the canvas ends under the printed frame.
    const frame = day.locator('.trip-map-surface__frame')
    expect
      .soft(await frame.evaluate((el) => getComputedStyle(el).outlineStyle))
      .toBe('solid')
    await expect.soft(frame).toBeInViewport({ ratio: 0.95, timeout: 2_000 })
    await page.keyboard.press('Tab')
    const rows = day.locator('.open-day__stops button')
    for (const [index, key] of [
      [0, 'Tab'],
      [1, 'Shift+Tab'],
      [0, ''],
    ] as const) {
      const row = rows.nth(index)
      await expect(row).toBeFocused()
      // A stop can be taller than the list. Read from the start in either direction.
      await expectMiddleInView(row.locator('.stop__start'))
      if (key) await page.keyboard.press(key)
    }
  })
}

test('the list includes the stops in groups and the ways on the map', async ({
  page,
}) => {
  await fillPhone(page)
  await page.clock.setFixedTime(new Date('2027-05-01T09:00:00Z'))
  await page.goto(trip)
  await expect(
    page.getByRole('group', { name: 'Map of the trip' }),
  ).toHaveAccessibleDescription(/Find a place/)
  await find(page).press('Enter')
  const show = search(page).getByText('Stops and ways', { exact: true })
  await show.press('Enter')
  const list = search(page).getByRole('list', { name: 'Stops and ways' })
  const stops = sampleTrip().items.filter((item) => isPoint(item.location))
  await expect(list.getByRole('listitem')).toHaveCount(stops.length)
  const words = await list.ariaSnapshot()
  for (const stop of stops) expect(words).toContain(stop.name)
  // The backup joins every two stops except for transport, also across days.
  const ways = stops.filter((item) => item.type !== 'transport').length - 1
  await expect(list.getByText(/On foot.*125 m.*2 min/)).toHaveCount(ways)
  await expect(
    list
      .getByRole('listitem')
      .filter({ hasText: 'Leave bags at Sample House Lisbon' })
      .last(),
  ).toContainText('Lunch at the food market')
  await show.press('Enter')
  await page.keyboard.press('Escape')
  await expect(find(page)).toBeFocused()
})

test('a late search says the count and its window gives the focus back', async ({
  page,
}) => {
  await fillPhone(page)
  let finish = () => {}
  const pending = new Promise<void>((resolve) => (finish = resolve))
  await page.route(PLACE_SERVER, async (route) => {
    await pending
    await route.fulfill({
      json: {
        elements: [
          {
            type: 'node',
            id: 1,
            lat: 38.77,
            lon: -9.13,
            tags: { name: 'Lisbon Airport', tourism: 'museum' },
          },
        ],
      },
    })
  })
  await page.goto(trip + '/today')
  await page.getByRole('link', { name: 'Plan', exact: true }).press('Enter')
  await find(page).press('Enter')
  const tools = search(page)
  const result = tools.getByRole('button', { name: /Lisbon Airport/ })
  await tools.getByLabel('Kind of place').selectOption('sights')
  const request = page.waitForRequest(PLACE_SERVER)
  await tools
    .getByRole('button', { name: 'Search', exact: true })
    .press('Enter')
  await request
  const notice = tools.getByRole('status')
  try {
    await expect.soft(notice).toHaveText('Searching…', { timeout: 1500 })
  } finally {
    finish()
  }
  await expect.soft(notice).toHaveText('1 place', { timeout: 3000 })
  await expect.soft(notice.getByRole('button')).toHaveCount(0)

  for (const close of ['Escape', 'Back']) {
    if (close === 'Back') {
      await page.setViewportSize({ width: 320, height: 568 })
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%'
      })
    }
    if (close === 'Escape') await result.click()
    else await result.press('Enter')
    const card = page.getByRole('dialog', { name: 'Lisbon Airport' })
    await expect(card).toBeVisible()
    await expect(
      card.getByRole('button', { name: 'Close', exact: true }),
    ).toBeInViewport()
    const inside = () =>
      card.evaluate((el) => el.contains(document.activeElement))
    await expect.poll(inside).toBe(true)
    for (const key of ['Shift+Tab', 'Tab', 'Shift+Tab']) {
      await page.keyboard.press(key)
      expect(await inside()).toBe(true)
      await expect(card.locator(':focus')).toHaveCSS('outline-style', 'solid')
    }
    // From the last day, Tab wraps to Close, then visits each of the seven days.
    const choices = card.getByRole('button')
    await expect(choices).toHaveCount(8)
    for (const choice of await choices.all()) {
      await page.keyboard.press('Tab')
      await expectFocusInView(choice)
    }
    if (close === 'Escape') await page.keyboard.press('Escape')
    else await page.evaluate(() => history.back())
    await expect(card).toHaveCount(0)
    await expect(result).toBeFocused()
  }
  await page.keyboard.press('Escape')
  await expect(find(page)).toBeFocused()
})
