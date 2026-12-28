import { expect, type Page } from '@playwright/test'
import { stubPlaceServer } from '@test/helpers/place-server'
import { readSeededTables } from '@test/helpers/seeded-db'
import { localDate, phoneTimeZone } from '@/shared/clock'
import { test } from './fixtures'

const TRIP_NAME = 'Singapore Day Trip'
// The trip starts in three days. A trip of today opens its day at once, and the handle for
// the height of the plan then hides. So the hour of the test would decide the result.
const THREE_DAYS = 3 * 86_400_000
const TRIP_DATE = localDate(new Date(Date.now() + THREE_DAYS), phoneTimeZone())

async function stubMapAndPoiRequests(page: Page): Promise<void> {
  await page.route(
    'https://tiles.openfreemap.org/styles/positron**',
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ version: 8, sources: {}, layers: [] }),
      })
    },
  )
  await stubPlaceServer(page, [])
}

async function setBaseCurrency(page: Page, currency: string): Promise<void> {
  await page.goto('/settings')
  const defaults = page.locator('.settings__section').filter({
    has: page.getByRole('heading', { name: 'New trips' }),
  })
  await defaults.getByRole('combobox').selectOption(currency)
}

async function createSameDayTrip(page: Page): Promise<string> {
  await page.goto('/')
  await page.getByRole('button', { name: 'New trip or import' }).click()
  await page.getByRole('button', { name: 'Start a new trip' }).click()

  const dialog = page.getByRole('dialog', { name: 'New trip' })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Name').fill(TRIP_NAME)

  const dateInputs = dialog.getByTestId('date-field-input')
  for (const field of [dateInputs.nth(0), dateInputs.nth(1)]) {
    await field.fill(TRIP_DATE)
    await field.press('Enter')
  }
  await expect(dateInputs.nth(0)).toHaveValue(TRIP_DATE)
  await expect(dateInputs.nth(1)).toHaveValue(TRIP_DATE)

  const createButton = dialog.getByRole('button', { name: 'Create trip' })
  await expect(createButton).toBeEnabled()
  await createButton.click()
  await expect(page.getByRole('heading', { name: TRIP_NAME })).toBeVisible()
  await expect(page).toHaveURL(/\/trips\/[0-9a-f-]+(?:\?.*)?$/)

  const tables = await readSeededTables(page)
  const trip = tables.trips.find((row) => row['name'] === TRIP_NAME)
  if (typeof trip?.['id'] !== 'string')
    throw new Error('Created trip was not persisted')
  return trip['id']
}

test.describe('F10.2/F10.3 new-trip guided flow', () => {
  // In WebKit, a request passes the service worker and misses the made-up answer.
  test.use({ serviceWorkers: 'block' })

  test('completes the cold-cache planning walkthrough without remounting the map', async ({
    emptyPage: page,
    browserName,
  }) => {
    await stubMapAndPoiRequests(page)

    const consoleFailures: string[] = []
    // Firefox also reports a lost context when the app removes the map itself.
    const reportsOwnRemoval = browserName === 'firefox'
    page.on('console', (message) => {
      if (
        message.type() === 'error' ||
        (!reportsOwnRemoval &&
          /webgl context (?:was )?lost/i.test(message.text()))
      ) {
        consoleFailures.push(`[console.${message.type()}] ${message.text()}`)
      }
    })
    page.on('pageerror', (error) =>
      consoleFailures.push(`[pageerror] ${error.message}`),
    )

    await setBaseCurrency(page, 'SGD')
    const tripId = await createSameDayTrip(page)

    const initialTables = await readSeededTables(page)
    const trip = initialTables.trips.find((row) => row['id'] === tripId)
    const tripDays = initialTables.days.filter(
      (row) => row['trip_id'] === tripId,
    )
    expect(trip?.['home_currency']).toBe('SGD')
    expect(tripDays).toHaveLength(1)
    expect(tripDays[0]?.['day_number']).toBe(1)
    expect(tripDays[0]?.['date']).toBe(TRIP_DATE)
    await expect(page.locator('.day-list__entry--highlighted')).toHaveCount(1)

    // On the first map, a finger covers hundreds of kilometres, so taps come closer.
    const firstDropPrompt = page.getByText(
      'Tap where your trip goes to come closer.',
    )
    await expect(firstDropPrompt).toBeVisible()
    const promptBox = await firstDropPrompt.boundingBox()
    const sheetBox = await page.locator('.trip-detail__sheet').boundingBox()
    if (!promptBox || !sheetBox) {
      throw new Error('First-drop prompt or trip sheet has no dimensions')
    }
    expect(promptBox.y + promptBox.height).toBeLessThan(sheetBox.y)

    const mapCanvas = page.locator('.maplibregl-canvas')
    await expect(mapCanvas).toBeVisible()
    await mapCanvas.evaluate((element) => {
      element.setAttribute('data-walkthrough-map', 'original')
    })

    const mapBox = await mapCanvas.boundingBox()
    if (!mapBox) throw new Error('Map canvas has no dimensions')
    const tapMap = () =>
      mapCanvas.click({ position: { x: mapBox.width / 2, y: 180 } })
    const nearPrompt = page.getByText('Tap the map to add your first place.')
    let taps = 0
    for (; !(await nearPrompt.isVisible()); taps++) {
      await tapMap()
      await page.waitForTimeout(1500)
    }
    // This trip has no goal, so its map starts with the world.
    expect(taps).toBe(4)
    const farTables = await readSeededTables(page)
    expect(farTables.pins.filter((row) => row['trip_id'] === tripId)).toEqual(
      [],
    )
    await tapMap()

    const swimlane = page.locator('[data-unscheduled-swimlane]')
    await expect(
      swimlane.getByRole('heading', { name: 'Choose a day for these places' }),
    ).toBeVisible()
    await expect(swimlane.getByText('Place 1', { exact: true })).toBeVisible()

    const droppedTables = await readSeededTables(page)
    expect(
      droppedTables.destinations.filter((row) => row['trip_id'] === tripId),
    ).toHaveLength(1)
    expect(
      droppedTables.pins.filter(
        (row) => row['trip_id'] === tripId && row['source'] === 'user',
      ),
    ).toHaveLength(1)

    await swimlane.getByRole('button', { name: 'Day 1' }).click()
    await expect(swimlane).toHaveCount(0)

    const assignedTables = await readSeededTables(page)
    const createdItem = assignedTables.items.find(
      (row) => row['name'] === 'Place 1',
    )
    expect(createdItem?.['day_id']).toBe(tripDays[0]?.['id'])
    expect(
      assignedTables.pins.find((row) => row['trip_id'] === tripId)?.['source'],
    ).toBe('itinerary')

    const preferences = await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem('trkip:preferences') ?? '{}') as Record<
          string,
          unknown
        >,
    )
    expect(preferences['hasCompletedFirstTrip']).toBe(true)

    await page.getByRole('tab', { name: /^bookings$/i }).click()
    // A trip without a booking says no sum, in no currency.
    await expect(page.getByText('No bookings yet.')).toBeVisible()
    await expect(page.locator('.bookings-tab__total-amount')).toHaveCount(0)
    await expect(page.locator('[data-walkthrough-map="original"]')).toHaveCount(
      1,
    )

    await page.getByRole('tab', { name: /^budget$/i }).click()
    await page.getByRole('button', { name: 'Set up budget' }).click()
    await expect(
      page.getByRole('heading', { name: 'Set up budget' }),
    ).toBeVisible()
    await expect(page.getByRole('combobox').first()).toHaveValue('SGD')
    await page.getByRole('button', { name: 'Cancel' }).click()
    await expect(page.locator('[data-walkthrough-map="original"]')).toHaveCount(
      1,
    )

    await page.getByRole('tab', { name: /^plan$/i }).click()
    const sheet = page.getByRole('region', { name: 'Plan and bookings' })
    const sheetHandle = page.getByRole('slider', {
      name: 'Drag to change the height',
    })
    const beforeDrag = await sheet.boundingBox()
    const handleBox = await sheetHandle.boundingBox()
    if (!beforeDrag || !handleBox)
      throw new Error('Trip sheet has no dimensions')

    await page.mouse.move(
      handleBox.x + handleBox.width / 2,
      handleBox.y + handleBox.height / 2,
    )
    await page.mouse.down()
    await page.mouse.move(
      handleBox.x + handleBox.width / 2,
      handleBox.y + handleBox.height / 2 - 87,
      { steps: 8 },
    )
    await page.mouse.up()

    const afterDrag = await sheet.boundingBox()
    if (!afterDrag) throw new Error('Trip sheet disappeared after drag')
    expect(afterDrag.height - beforeDrag.height).toBeGreaterThan(75)
    expect(afterDrag.height - beforeDrag.height).toBeLessThan(100)

    await page.getByRole('button', { name: 'Find a place' }).click()
    const tools = page.getByRole('region', {
      name: 'Find a place',
    })
    await expect(tools).toBeVisible()
    await tools.getByTestId('map-layer-control-category').selectOption('food')
    await tools.getByRole('button', { name: 'Search', exact: true }).click()
    await expect(tools.getByText('No places found.')).toBeVisible()
    await tools.getByRole('button', { name: 'Close' }).click()

    const scrubber = page.locator('.plan-tab__scrubber')
    await scrubber.getByRole('button', { name: 'By hour', exact: true }).click()
    await expect(page.locator('.plan-hour-column')).toBeVisible()
    await scrubber
      .getByRole('button', { name: 'Whole trip', exact: true })
      .click()
    await expect(page.locator('.plan-trip-overview')).toBeVisible()
    await scrubber.getByRole('button', { name: 'By day', exact: true }).click()
    await expect(page.locator('.day-list__entry')).toHaveCount(1)

    await expect(page.locator('[data-walkthrough-map="original"]')).toHaveCount(
      1,
    )

    await page.getByRole('tab', { name: /^bookings$/i }).click()
    await page.getByRole('button', { name: 'Add booking' }).click()
    await expect(page).toHaveURL(/\/bookings\/new$/)
    await page.getByText('More', { exact: true }).click()
    await expect(page.getByRole('textbox', { name: 'Currency' })).toHaveValue(
      'SGD',
    )
    await page.getByRole('link', { name: 'Back to bookings' }).click()
    await expect(
      page.getByRole('tab', { name: /^bookings$/i }),
    ).toHaveAttribute('aria-selected', 'true')

    expect(consoleFailures).toEqual([])
  })

  test('persists the explicit guided-planning preference', async ({
    emptyPage: page,
  }) => {
    await page.goto('/settings')
    const planning = page.getByRole('group', {
      name: 'Tips for the first trip',
    })

    await planning.getByRole('button', { name: 'On' }).click()
    await expect(planning.getByRole('button', { name: 'On' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await page.reload()
    await expect(planning.getByRole('button', { name: 'On' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    const stored = await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem('trkip:preferences') ?? '{}') as Record<
          string,
          unknown
        >,
    )
    expect(stored['guidedPlanningEnabled']).toBe(true)
  })
})
