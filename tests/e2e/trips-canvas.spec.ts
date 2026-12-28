import { sampleTrip, seedOf } from '@test/helpers/sample-trip'
import { installSeededDb } from '@test/helpers/seeded-db'
import { test, expect, SEED } from './fixtures'

test.describe('Empty Trips', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true })

  for (const online of [true, false]) {
    test(`the framed world map stands above the first actions ${online ? 'with' : 'without'} a signal`, async ({
      emptyPage: page,
    }) => {
      if (!online) {
        await page.addInitScript(() =>
          Object.defineProperty(navigator, 'onLine', { get: () => false }),
        )
      }
      await page.goto('/')
      const map = page.getByRole('figure')
      const index = page.getByRole('region', { name: 'Your trips' })
      await expect(map).toBeInViewport({ ratio: 1 })
      await expect(
        page.getByRole('list', { name: 'Trips on the map' }),
      ).toHaveCount(0)

      const frame = await map.boundingBox()
      const message = await index.getByText('No trips yet.').boundingBox()
      expect(message?.y).toBeGreaterThanOrEqual(
        (frame?.y ?? 0) + (frame?.height ?? 0),
      )
      await expect(
        index.getByRole('button', { name: 'New trip', exact: true }),
      ).toBeInViewport({ ratio: 1 })
      await expect(
        index.getByRole('link', { name: 'Import', exact: true }),
      ).toBeInViewport({ ratio: 1 })
    })
  }

  test('nothing moves when a slow map comes', async ({ emptyPage: page }) => {
    let send: () => void = () => {}
    const held = new Promise<void>((resolve) => (send = resolve))
    const root = 'https://tiles.openfreemap.org/'
    await page.route(root + '**', async (route) => {
      const path = route.request().url().slice(root.length)
      if (path.startsWith('styles/')) {
        const openmaptiles = { type: 'vector', url: root + 'planet' }
        await route.fulfill({
          json: { version: 8, sources: { openmaptiles }, layers: [] },
        })
      } else if (path === 'planet') {
        await held
        await route.fulfill({
          json: { tiles: [root + 'planet/{z}/{x}/{y}.pbf'], maxzoom: 14 },
        })
      } else await route.fulfill({ status: 204 })
    })
    await page.goto('/')
    const margin = page.locator('.paper-map figcaption')
    const credit = margin.getByRole('link', { name: '© OpenMapTiles' })
    const message = page.getByText('No trips yet.')
    await expect(credit).toBeVisible()
    await expect(margin.locator('.maplibregl-ctrl-attrib')).toHaveCount(0)
    const before = [await credit.boundingBox(), await message.boundingBox()]

    send()
    await expect(margin.locator('.maplibregl-ctrl-attrib')).toBeVisible()
    await expect(margin.locator('.maplibregl-ctrl-scale')).toBeVisible()
    await expect(credit).toHaveCount(1)
    expect([await credit.boundingBox(), await message.boundingBox()]).toEqual(
      before,
    )
  })

  test('the first actions fit at double text size and lead to the form and import', async ({
    emptyPage: page,
  }) => {
    await page.goto('/')
    const index = page.getByRole('region', { name: 'Your trips' })
    const start = index.getByRole('button', { name: 'New trip', exact: true })
    const load = index.getByRole('link', { name: 'Import', exact: true })
    await expect(index.getByText('No trips yet.')).toBeVisible()
    await page.evaluate(async () => {
      document.documentElement.style.fontSize = '200%'
      await document.fonts.ready
    })
    for (const control of [start, load]) {
      await expect(control).toBeInViewport({ ratio: 1 })
      const box = await control.boundingBox()
      expect(box?.height).toBeGreaterThanOrEqual(48)
      expect(box?.width).toBeGreaterThanOrEqual(48)
    }
    const credits = await page.locator('.paper-map figcaption').boundingBox()
    const message = await index.getByText('No trips yet.').boundingBox()
    expect(message?.y).toBeGreaterThanOrEqual(
      (credits?.y ?? 0) + (credits?.height ?? 0),
    )
    await start.tap()
    const form = page.getByRole('dialog', { name: 'New trip' })
    await expect(form.getByLabel('Name')).toBeFocused()
    await form.getByRole('button', { name: 'Cancel' }).tap()
    await expect(form).toHaveCount(0)
    await expect(start).toBeFocused()
    await load.tap()
    await expect(page).toHaveURL(/\/import$/)
    await expect(
      page.getByRole('heading', { name: 'Import trip' }),
    ).toBeVisible()
  })

  test('Cancel returns to Add when the menu opened the form', async ({
    emptyPage: page,
  }) => {
    await page.goto('/')
    const add = page.getByRole('button', { name: 'New trip or import' })
    await add.press('Enter')
    const load = page.getByRole('button', { name: 'Import a trip' })
    await expect(load).toBeVisible()
    await page.getByRole('button', { name: 'Start a new trip' }).press('Enter')
    const form = page.getByRole('dialog', { name: 'New trip' })
    await form.getByRole('button', { name: 'Cancel' }).press('Enter')
    await expect(form).toHaveCount(0)
    await expect(add).toBeFocused()
    await add.tap()
    await load.tap()
    await expect(page).toHaveURL(/\/import$/)
  })
})

test.describe('Trips world canvas', () => {
  test('loads tag metadata and composes continent and tag filters', async ({
    seededPage,
  }) => {
    // The filters are open on a wide screen only, and WebKit has the size of a phone.
    await seededPage.setViewportSize({ width: 1280, height: 720 })
    await seededPage.goto('/')

    const journal = seededPage.getByRole('region', { name: 'Your trips' })
    await expect(journal.getByText('Japan 2026', { exact: true })).toBeVisible()
    await expect(
      journal.getByText('London 2025', { exact: true }),
    ).toBeVisible()
    await expect(
      journal.getByText('California 2027', { exact: true }),
    ).toBeVisible()
    await expect(journal.getByRole('button', { name: '#city' })).toBeVisible()
    await expect(
      journal.getByRole('button', { name: '#road-trip' }),
    ).toBeVisible()
    const years = journal.getByRole('group', { name: 'Your trips by year' })
    await expect(years).toBeVisible()

    await journal.getByRole('button', { name: 'Asia', exact: true }).click()
    await expect(years).toHaveCount(0)
    await expect(journal.getByText('Japan 2026', { exact: true })).toBeVisible()
    await expect(journal.getByText('London 2025', { exact: true })).toHaveCount(
      0,
    )
    await expect(
      journal.getByText('California 2027', { exact: true }),
    ).toHaveCount(0)

    await journal.getByRole('button', { name: '#city' }).click()
    await expect(
      journal.getByText('No trips match these filters.'),
    ).toBeVisible()
    await expect(journal.getByRole('button', { name: 'New trip' })).toHaveCount(
      0,
    )
    await expect(journal.getByRole('link', { name: 'Import' })).toHaveCount(0)

    await journal.getByRole('button', { name: 'Asia', exact: true }).click()
    await expect(
      journal.getByText('California 2027', { exact: true }),
    ).toBeVisible()
    await expect(journal.getByText('Japan 2026', { exact: true })).toHaveCount(
      0,
    )
  })

  test('maps persisted statuses and highlights a trip from its pin', async ({
    seededPage,
  }) => {
    await seededPage.goto('/')

    await expect(
      seededPage.getByRole('button', { name: 'Japan 2026 on the map' }),
    ).toHaveClass(/trips-pin--planning/)
    await expect(
      seededPage.getByRole('button', { name: 'London 2025 on the map' }),
    ).toHaveClass(/trips-pin--past/)
    await expect(
      seededPage.getByRole('button', { name: 'California 2027 on the map' }),
    ).toHaveClass(/trips-pin--upcoming/)

    await seededPage
      .getByRole('button', { name: 'Japan 2026 on the map' })
      .click()
    await expect(seededPage.locator('[data-trip-id="japan-2026"]')).toHaveClass(
      /field-journal__row--active/,
    )
  })
})

test('trips in the same year start with the first row and no year links', async ({
  page,
}) => {
  await installSeededDb(page, {
    trips: [
      {
        ...SEED.trips[2],
        start_date: '2026-09-05',
        end_date: '2026-09-12',
      },
      SEED.trips[0],
    ],
  })
  await page.clock.setFixedTime(new Date('2026-03-02T12:00:00Z'))
  await page.goto('/')
  const index = page.getByRole('region', { name: 'Your trips' })
  await expect(index.locator('[data-trip-id]')).toHaveCount(2)
  await expect(
    index.getByRole('group', { name: 'Your trips by year' }),
  ).toHaveCount(0)
  const first = index.locator('[data-trip-id]').first()
  await expect(first).toHaveAttribute('data-trip-id', 'japan-2026')
  await expect(first.getByText('Next', { exact: true })).toBeVisible()
  await expect(first).toBeInViewport({ ratio: 1 })
})

test('a test day takes priority over a later trip and the status flag', async ({
  seededPage: page,
}) => {
  await page.clock.setFixedTime(new Date('2026-10-15T12:00:00Z'))
  await page.addInitScript(() => {
    const startedAt = Date.now()
    localStorage.setItem(
      'tabiki:test-day',
      JSON.stringify({
        tripId: 'japan-2026',
        zone: 'Asia/Tokyo',
        offset: Date.parse('2026-04-02T03:00:00Z') - startedAt,
        startedAt,
      }),
    )
  })
  await page.goto('/')
  const first = page.locator('[data-trip-id]').first()
  await expect(first).toHaveAttribute('data-trip-id', 'japan-2026')
  await expect(first.getByText('Today', { exact: true })).toBeVisible()
  await expect(first).toContainText('1 to 14 Apr 2026')
})

test('past trips without places open from the index without an empty map', async ({
  page,
}) => {
  await installSeededDb(page, { trips: [SEED.trips[0]] })
  await page.clock.setFixedTime(new Date('2028-01-20T12:00:00Z'))
  await page.goto('/')
  const index = page.getByRole('region', { name: 'Your trips' })
  await expect(index.getByText('Japan 2026')).toBeVisible()
  await expect(index.getByText('Next', { exact: true })).toHaveCount(0)
  await expect(page.locator('.paper-map')).toHaveCount(0)
  await expect(
    page.getByRole('group', { name: 'Your trips by year' }),
  ).toHaveCount(0)
  await index.getByRole('button', { name: 'Japan 2026' }).click()
  await expect(page).toHaveURL(/\/trips\/japan-2026$/)
})

test('the four controls keep whole labels at twice the text size', async ({
  seededPage: page,
}) => {
  await page.clock.setFixedTime(new Date('2026-04-03T05:00:00Z'))
  await page.goto('/')
  const nav = page.locator('nav.tab-bar')
  await expect(nav.getByRole('link', { name: 'Today' })).toBeVisible()
  await expect(
    nav.getByRole('button', { name: 'New trip or import' }),
  ).toHaveText('Add')
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
  })
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 664 })
    const labels = await nav
      .locator('a > span,.tab-action > span')
      .evaluateAll((els) =>
        els.map((el) => {
          const text = document.createRange()
          text.selectNodeContents(el)
          const { left, right } = text.getBoundingClientRect()
          return {
            left,
            right,
            lines: text.getClientRects().length,
            font: getComputedStyle(el).fontSize,
          }
        }),
      )
    expect(labels).toHaveLength(4)
    let edge = 0
    for (const label of labels) {
      expect(label.font).toBe('26px')
      expect(label.lines).toBe(1)
      expect(label.left).toBeGreaterThanOrEqual(edge)
      expect(label.right).toBeLessThanOrEqual(width)
      edge = label.right
    }
  }
})

test('one trip opens on its country, with the pin on the first destination', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 664 })
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  )
  await installSeededDb(page, seedOf(sampleTrip()))
  await page.goto('/')
  const scale = page.locator('.maplibregl-ctrl-scale')
  await expect(scale).toHaveText(/^(100|200)\skm$/)

  // The map leaves at least 40 percent of the page to the list.
  const map = await page.locator('.paper-map').boundingBox()
  const main = await page.locator('main').boundingBox()
  expect(map?.height).toBeLessThanOrEqual(0.6 * (main?.height ?? 0) + 1)
  await expect(page.locator('[data-trip-id="portugal-sample"]')).toBeInViewport(
    { ratio: 1 },
  )

  // Lisbon is the first of the two cities. The map centres the only pin.
  const frame = await page.locator('.trips-view__canvas').boundingBox()
  const pin = await page
    .getByRole('button', { name: 'Portugal Sample on the map' })
    .boundingBox()
  if (!frame || !pin) throw new Error('The map or its pin has no size')
  expect(
    Math.abs(pin.x + pin.width / 2 - frame.x - frame.width / 2),
  ).toBeLessThan(4)
  expect(
    Math.abs(pin.y + pin.height / 2 - frame.y - frame.height / 2),
  ).toBeLessThan(4)
})
