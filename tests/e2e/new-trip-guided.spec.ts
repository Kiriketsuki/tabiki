import { expect, type Page } from '@playwright/test'
import { readSeededTables } from '@test/helpers/seeded-db'
import { test } from './fixtures'

const TRIP_NAME = 'Singapore Day Trip'
const TRIP_DATE = new Date().toISOString().slice(0, 10)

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
  await page.route(
    'https://overpass-api.de/api/interpreter**',
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ elements: [] }),
      })
    },
  )
}

async function setBaseCurrency(page: Page, currency: string): Promise<void> {
  await page.goto('/settings')
  const defaults = page.locator('.settings__section').filter({
    has: page.getByRole('heading', { name: 'Trip Defaults' }),
  })
  await defaults.getByRole('combobox').selectOption(currency)
}

async function createSameDayTrip(page: Page): Promise<string> {
  await page.goto('/')
  await page.getByRole('button', { name: 'New trip menu' }).click()
  await page.getByRole('button', { name: 'Start a new trip' }).click()

  const dialog = page.getByRole('dialog', { name: 'New trip' })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Name').fill(TRIP_NAME)

  const dateInputs = dialog.getByTestId('date-field-input')
  await dateInputs.nth(1).fill(TRIP_DATE)
  await dateInputs.nth(1).press('Enter')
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
  test('completes the cold-cache planning walkthrough without remounting the map', async ({
    emptyPage: page,
  }) => {
    await stubMapAndPoiRequests(page)

    const consoleFailures: string[] = []
    page.on('console', (message) => {
      if (
        message.type() === 'error' ||
        /webgl context (?:was )?lost/i.test(message.text())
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

    const firstDropPrompt = page.getByText(
      'Tap anywhere to drop your first destination.',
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
    await mapCanvas.click({ position: { x: mapBox.width / 2, y: 180 } })

    const swimlane = page.locator('[data-unscheduled-swimlane]')
    await expect(
      swimlane.getByRole('heading', { name: 'Assign your map drops to a day' }),
    ).toBeVisible()
    await expect(
      swimlane.getByText('Pinned place 1', { exact: true }),
    ).toBeVisible()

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
      (row) => row['name'] === 'Pinned place 1',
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
    await expect(page.locator('.bookings-tab__total-amount')).toContainText(
      'SGD',
    )
    await expect(page.locator('.bookings-tab__total-amount')).toContainText('0')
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
    const sheet = page.getByRole('region', { name: 'Trip sheet' })
    const sheetHandle = page.getByRole('slider', {
      name: 'Drag to resize sheet',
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

    await page
      .getByRole('button', { name: 'Open map layers and POI search' })
      .click()
    const tools = page.getByRole('region', {
      name: 'Map layers and POI search',
    })
    await expect(tools).toBeVisible()
    await tools.getByTestId('map-layer-control-category').selectOption('food')
    await tools.getByRole('button', { name: 'Search', exact: true }).click()
    await expect(tools.getByText('No places found.')).toBeVisible()
    await tools.getByRole('button', { name: 'Collapse map tools' }).click()

    const scrubber = page.locator('.plan-tab__scrubber')
    await scrubber.locator('.plan-tab__scrubber-toggle').click()
    await scrubber.getByRole('button', { name: 'hour', exact: true }).click()
    await expect(page.locator('.plan-hour-column')).toBeVisible()
    await scrubber.getByRole('button', { name: 'trip', exact: true }).click()
    await expect(page.locator('.plan-trip-overview')).toBeVisible()
    await scrubber.getByRole('button', { name: 'day', exact: true }).click()
    await expect(page.locator('.day-list__entry')).toHaveCount(1)

    await expect(page.locator('[data-walkthrough-map="original"]')).toHaveCount(
      1,
    )

    await page.getByRole('tab', { name: /^bookings$/i }).click()
    await page.getByRole('button', { name: 'Add booking' }).click()
    await expect(page).toHaveURL(/\/bookings\/new$/)
    await expect(
      page.getByRole('textbox', { name: 'Cost Currency' }),
    ).toHaveValue('SGD')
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
      name: 'Show guided hints when planning',
    })

    await planning.getByRole('button', { name: 'On' }).click()
    await expect(planning.getByRole('button', { name: 'On' })).toHaveClass(
      /settings__segment--active/,
    )
    await page.reload()
    await expect(planning.getByRole('button', { name: 'On' })).toHaveClass(
      /settings__segment--active/,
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
