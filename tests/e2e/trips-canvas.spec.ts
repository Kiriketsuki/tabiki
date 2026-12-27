import { installSeededDb } from '@test/helpers/seeded-db'
import { test, expect, SEED } from './fixtures'

test.describe('Trips world canvas', () => {
  test('loads tag metadata and composes continent and tag filters', async ({
    seededPage,
  }) => {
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
