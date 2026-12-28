import { expect, test, type Page } from '@playwright/test'
import { isPoint } from '@/shared/point'
import { fillPhone, phone, trip } from '@test/helpers/filled-trip'
import { PLACE_SERVER } from '@test/helpers/place-server'
import { sampleTrip } from '@test/helpers/sample-trip'

test.use({ ...phone, reducedMotion: 'reduce' })
test.describe.configure({ timeout: 60_000 })

const search = (page: Page) =>
  page.getByRole('region', { name: 'Find a place' })
const find = (page: Page) => page.getByRole('button', { name: 'Find a place' })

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
    await result.press('Enter')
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
    }
    // From the last day, Tab wraps to Close, then visits each of the seven days.
    const choices = card.getByRole('button')
    await expect(choices).toHaveCount(8)
    for (const choice of await choices.all()) {
      await page.keyboard.press('Tab')
      await expect(choice).toBeFocused()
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
    if (close === 'Escape') await page.keyboard.press('Escape')
    else await page.evaluate(() => history.back())
    await expect(card).toHaveCount(0)
    await expect(result).toBeFocused()
  }
  await page.keyboard.press('Escape')
  await expect(find(page)).toBeFocused()
})
