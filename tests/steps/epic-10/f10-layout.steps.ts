import { Given, Then, When } from '@cucumber/cucumber'
import { expect, type Locator } from '@playwright/test'
import { SEED } from '@test/e2e/fixtures'
import type { TrKipWorld } from '../support/world'

interface ScenarioState {
  lastElement?: Locator
  indexLeft?: number
}

const scenarioState = new WeakMap<TrKipWorld, ScenarioState>()

function stateFor(world: TrKipWorld): ScenarioState {
  const existing = scenarioState.get(world)
  if (existing) return existing
  const created: ScenarioState = {}
  scenarioState.set(world, created)
  return created
}

function tripIdForLabel(label: string): string {
  const normalized = label.toLowerCase()
  if (normalized.includes('japan')) return 'japan-2026'
  if (normalized.includes('london') || normalized.includes('europe')) {
    return 'london-2025'
  }
  if (normalized.includes('california')) return 'california-2027'
  throw new Error(`No seeded trip matches ${label}`)
}

Given('the dev server is running', async function () {
  const response = await fetch(
    process.env.BDD_BASE_URL ?? 'http://127.0.0.1:4173',
  )
  expect(response.ok).toBe(true)
})

Given(
  'a trip {string} exists in the local database',
  async function (this: TrKipWorld, slug: string) {
    expect(SEED.trips.some((trip) => trip['id'] === slug)).toBe(true)
    await this.seedTables(SEED)
  },
)

Given('trips exist in the local database', async function (this: TrKipWorld) {
  await this.seedTables(SEED)
})

Given(
  'the trips include a {string} trip in Europe and one in Asia',
  function (tag: string) {
    const normalizedTag = tag.replace(/^#/, '')
    const matchingTripIds = new Set(
      SEED.trip_tags
        ?.filter((row) => row['tag'] === normalizedTag)
        .map((row) => row['trip_id']),
    )
    expect(matchingTripIds.has('london-2025')).toBe(true)
    expect(matchingTripIds.has('japan-2026')).toBe(true)
  },
)

Given(
  'the viewport is {int} pixels wide',
  async function (this: TrKipWorld, width: number) {
    await this.page.setViewportSize({
      width,
      height: width <= 375 ? 812 : width <= 768 ? 1024 : 900,
    })
  },
)

Given(
  'three trip pins are visible on the world canvas',
  async function (this: TrKipWorld) {
    await this.goto('/')
    await expect(
      this.page
        .getByRole('list', { name: 'Trips on the map' })
        .locator('button'),
    ).toHaveCount(3)
  },
)

When(
  'the user visits {string}',
  async function (this: TrKipWorld, path: string) {
    await this.goto(path)
  },
)

When(
  'the user navigates to {string}',
  async function (this: TrKipWorld, path: string) {
    await this.goto(path)
  },
)

When(
  'the user selects the {string} continent chip and the {string} tag',
  async function (this: TrKipWorld, continent: string, tag: string) {
    await this.goto('/')
    const journal = this.page.getByRole('region', { name: 'Your trips' })
    await journal.getByRole('button', { name: continent, exact: true }).click()
    await journal.getByRole('button', { name: tag, exact: true }).click()
  },
)

When(
  'the user taps the {string} pin',
  async function (this: TrKipWorld, label: string) {
    await this.page
      .getByRole('button', {
        name: new RegExp(`^\\d+\\. ${label}.* on the map$`),
      })
      .click()
  },
)

When(
  'the user drags the trips heading {int} pixels to the right',
  async function (this: TrKipWorld, distance: number) {
    if (new URL(this.page.url()).pathname !== '/') await this.goto('/')

    const card = this.page.getByRole('region', { name: 'Your trips' })
    const anchor = await card.boundingBox()
    if (!anchor) throw new Error('The index has no position')
    const handle = this.page.getByRole('heading', { name: 'Your trips' })
    const box = await handle.boundingBox()
    if (!box) throw new Error('The trips heading has no size')

    await this.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await this.page.mouse.down()
    await this.page.mouse.move(
      box.x + box.width / 2 + distance,
      box.y + box.height / 2,
      { steps: 10 },
    )
    await this.page.mouse.up()

    const draggedBox = await card.boundingBox()
    if (!draggedBox) throw new Error('The index disappeared after the drag')
    expect(Math.abs(draggedBox.x - anchor.x)).toBeLessThanOrEqual(2)
    stateFor(this).indexLeft = anchor.x
  },
)

When('the user reloads the page', async function (this: TrKipWorld) {
  await this.page.reload()
})

Then(
  'the {string} element is visible',
  async function (this: TrKipWorld, selector: string) {
    const element = this.page.locator(selector)
    stateFor(this).lastElement = element
    await expect(element).toBeVisible()
  },
)

Then('it is anchored to the bottom edge', async function (this: TrKipWorld) {
  const element = stateFor(this).lastElement
  if (!element) throw new Error('No element was selected by the previous step')
  const box = await element.boundingBox()
  const viewport = this.page.viewportSize()
  if (!box || !viewport)
    throw new Error('Element or viewport has no dimensions')
  expect(Math.abs(box.y + box.height - viewport.height)).toBeLessThanOrEqual(2)
})

Then('it spans the full width', async function (this: TrKipWorld) {
  const element = stateFor(this).lastElement
  if (!element) throw new Error('No element was selected by the previous step')
  const box = await element.boundingBox()
  const viewport = this.page.viewportSize()
  if (!box || !viewport)
    throw new Error('Element or viewport has no dimensions')
  expect(Math.abs(box.x)).toBeLessThanOrEqual(1)
  expect(Math.abs(box.width - viewport.width)).toBeLessThanOrEqual(2)
})

Then(
  'no {string} is rendered',
  async function (this: TrKipWorld, selector: string) {
    await expect(this.page.locator(selector)).toHaveCount(0)
  },
)

Then(
  'the shell uses plain paper and marks the current Trips link with a line',
  async function (this: TrKipWorld) {
    await expect(this.page.locator('body')).toHaveCSS(
      'background-image',
      'none',
    )
    const current = this.page
      .locator('nav.tab-bar')
      .getByRole('link', { name: 'Trips' })
    await expect(current).toHaveAttribute('aria-current', 'page')
    expect(
      await current.evaluate(
        (link) => getComputedStyle(link, '::before').borderTopWidth,
      ),
    ).toBe('4px')
  },
)

Then(
  'the {string} root element does not set a solid {string}',
  async function (this: TrKipWorld, rootClass: string, property: string) {
    const value = await this.page
      .locator(`.${rootClass}`)
      .evaluate(
        (element, cssProperty) =>
          getComputedStyle(element).getPropertyValue(cssProperty),
        property,
      )
    expect(['transparent', 'rgba(0, 0, 0, 0)', '']).toContain(value.trim())
  },
)

Then(
  'each day has one row with its number, date and stops',
  async function (this: TrKipWorld) {
    const plan = this.page.locator('.trip-detail__sheet')
    await expect(plan.locator('svg.plan-tab__waveform')).toHaveCount(0)
    const rows = plan.locator('.day-list__entry')
    await expect(rows.first()).toBeVisible()
    for (const [index, row] of (await rows.all()).entries()) {
      await expect(row).toContainText(`Day ${index + 1}`)
      await expect(row).toContainText(/\d+ [A-Z][a-z]{2}/)
      await expect(row).toContainText(/\d+ stops?/)
    }
  },
)

Then(
  'the map stands in a frame with its scale and credits below',
  async function (this: TrKipWorld) {
    const frame = this.page.locator('.trip-map-surface__frame')
    expect(
      await frame.evaluate((part) => getComputedStyle(part).borderTopWidth),
    ).toBe('2px')
    const box = await frame.boundingBox()
    const margin = await this.page.locator('.map-margin').boundingBox()
    if (!box || !margin) throw new Error('A part of the map has no dimensions')
    expect(margin.y).toBeGreaterThanOrEqual(box.y + box.height - 1)
  },
)

Then(
  'the trips screen has one title and a map frame clear of the index',
  async function (this: TrKipWorld) {
    const title = this.page.locator('main h1')
    await expect(title).toHaveCount(1)
    await expect(title).toHaveText('Your trips')
    const frame = this.page.locator('.paper-map > div')
    await expect(frame).toHaveCSS('border-top-width', '2px')
    const map = await frame.boundingBox()
    const index = await this.page.locator('.field-journal').boundingBox()
    if (!map || !index) throw new Error('The map or index has no size')
    expect(map.y + map.height <= index.y || map.x + map.width <= index.x).toBe(
      true,
    )
  },
)

Then(
  'the trip name and its dates stand above the map',
  async function (this: TrKipWorld) {
    const banner = this.page.locator('.trip-detail__banner')
    await expect(banner.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(banner.locator('.trip-detail__banner-range')).toBeVisible()
    const box = await banner.boundingBox()
    const map = await this.page.locator('[data-trip-map-surface]').boundingBox()
    if (!box || !map) throw new Error('A part of the trip has no dimensions')
    expect(box.x).toBeLessThanOrEqual(20)
    expect(box.y).toBeLessThanOrEqual(20)
    expect(box.y + box.height).toBeLessThanOrEqual(map.y)
  },
)

Then(
  '{string} stands below the trip name',
  async function (this: TrKipWorld, component: string) {
    expect(component).toBe('TripMapSurface')
    const surfaceBox = await this.page
      .locator('[data-trip-map-surface]')
      .boundingBox()
    const contentBox = await this.page
      .locator('.app-shell__content')
      .boundingBox()
    const bannerBox = await this.page
      .locator('.trip-detail__banner')
      .boundingBox()
    if (!surfaceBox || !contentBox || !bannerBox)
      throw new Error('Map surface is not laid out')
    const top = bannerBox.y + bannerBox.height
    const bottom = contentBox.y + contentBox.height
    // The page keeps 16 pixels free on both sides.
    expect(surfaceBox.x - contentBox.x).toBeCloseTo(16, 0)
    expect(contentBox.width - surfaceBox.width).toBeCloseTo(32, 0)
    expect(Math.abs(surfaceBox.y - top)).toBeLessThanOrEqual(2)
    expect(
      Math.abs(surfaceBox.y + surfaceBox.height - bottom),
    ).toBeLessThanOrEqual(2)
  },
)

Then(
  'the arrow to the north shows only on a turned map',
  async function (this: TrKipWorld) {
    const north = this.page.getByRole('button', {
      name: 'Turn the map to north',
    })
    await expect(this.page.locator('.map-scale')).toBeVisible()
    await expect(north).toHaveCount(0)
    const canvas = this.page.locator('.maplibregl-canvas')
    await canvas.focus()
    await this.page.keyboard.press('Shift+ArrowRight')
    await expect(north).toBeVisible()
    await north.click()
    await expect(north).toHaveCount(0)
  },
)

Then(
  'the bottom sheet exposes the tabs {string}, {string}, and {string}',
  async function (
    this: TrKipWorld,
    first: string,
    second: string,
    third: string,
  ) {
    for (const tab of [first, second, third]) {
      await expect(
        this.page.getByRole('tab', { name: new RegExp(`^${tab}$`, 'i') }),
      ).toBeVisible()
    }
  },
)

Then(
  'no heading with text {string} is rendered',
  async function (this: TrKipWorld, heading: string) {
    await expect(
      this.page.getByRole('heading', { name: heading, exact: true }),
    ).toHaveCount(0)
  },
)

Then(
  /^the Cards\/List toggle is not rendered$/,
  async function (this: TrKipWorld) {
    await expect(this.page.locator('[data-view-mode]')).toHaveCount(0)
  },
)

Then(
  'the URL becomes {string}',
  async function (this: TrKipWorld, expectedPath: string) {
    await expect(this.page).toHaveURL(
      `${process.env.BDD_BASE_URL ?? 'http://127.0.0.1:4173'}${expectedPath}`,
    )
  },
)

Then(
  'the {word} tab is the active sheet tab',
  async function (this: TrKipWorld, tab: string) {
    await expect(
      this.page.getByRole('tab', { name: new RegExp(`^${tab}$`, 'i') }),
    ).toHaveAttribute('aria-selected', 'true')
  },
)

Then(
  'the router redirects to {string}',
  async function (this: TrKipWorld, path: string) {
    await expect(this.page).toHaveURL(
      `${process.env.BDD_BASE_URL ?? 'http://127.0.0.1:4173'}${path}`,
    )
  },
)

Then(
  'the trips map is framed above the tab bar',
  async function (this: TrKipWorld) {
    const canvas = this.page.locator('.trips-view__canvas .maplibregl-canvas')
    await expect(canvas).toBeVisible()
    const canvasBox = await canvas.boundingBox()
    const tabBox = await this.page.locator('.tab-bar').boundingBox()
    if (!canvasBox || !tabBox)
      throw new Error('Canvas or tab bar has no dimensions')
    expect(canvasBox.y + canvasBox.height).toBeLessThanOrEqual(tabBox.y)
  },
)

Then(
  'a {string} is rendered with filter chips and a trip list',
  async function (this: TrKipWorld, component: string) {
    expect(component).toBe('FieldJournalCard')
    const journal = this.page.getByRole('region', { name: 'Your trips' })
    await expect(journal).toBeVisible()
    await expect(
      journal.getByRole('group', { name: 'Show by continent' }),
    ).toBeVisible()
    await expect(journal.locator('.field-journal__list')).toBeVisible()
  },
)

Then(
  'the year index leads to a trip without filtering the others',
  async function (this: TrKipWorld) {
    const years = this.page.getByRole('group', { name: 'Your trips by year' })
    await expect(years).toBeVisible()
    await years.getByRole('button', { name: 'All years' }).click()
    await years.getByRole('button', { name: '2025' }).click()
    await expect(
      this.page.locator('[data-trip-id="london-2025"] button'),
    ).toBeFocused()
    await expect(this.page.locator('[data-trip-id]')).toHaveCount(3)
  },
)

Then(
  'the {string} and {string} toggle is not present anywhere',
  async function (this: TrKipWorld, first: string, second: string) {
    await expect(
      this.page.getByRole('button', { name: first, exact: true }),
    ).toHaveCount(0)
    await expect(
      this.page.getByRole('button', { name: second, exact: true }),
    ).toHaveCount(0)
  },
)

Then(
  'the list shows only the European road trip',
  async function (this: TrKipWorld) {
    const journal = this.page.getByRole('region', { name: 'Your trips' })
    await expect(
      journal.getByText('London 2025', { exact: true }),
    ).toBeVisible()
    await expect(journal.getByText('Japan 2026', { exact: true })).toHaveCount(
      0,
    )
    await expect(
      journal.getByText('California 2027', { exact: true }),
    ).toHaveCount(0)
  },
)

Then(
  'the {string} row is highlighted and scrolled into view in the index',
  async function (this: TrKipWorld, label: string) {
    const tripId = tripIdForLabel(label)
    const row = this.page.locator(`[data-trip-id="${tripId}"]`)
    const list = this.page.locator('.field-journal__list')
    await expect(row).toHaveClass(/field-journal__row--active/)
    await expect(row).toBeInViewport({ ratio: 1 })
    await expect
      .poll(async () => {
        const rowBox = await row.boundingBox()
        const listBox = await list.boundingBox()
        if (!rowBox || !listBox) return false
        return (
          rowBox.y >= listBox.y &&
          rowBox.y + rowBox.height <= listBox.y + listBox.height
        )
      })
      .toBe(true)
  },
)

Then('the index stays in the same column', async function (this: TrKipWorld) {
  const expectedX = stateFor(this).indexLeft
  if (expectedX === undefined)
    throw new Error('No original position was recorded')
  const box = await this.page
    .getByRole('region', { name: 'Your trips' })
    .boundingBox()
  if (!box) throw new Error('The index has no dimensions after reload')
  expect(Math.abs(box.x - expectedX)).toBeLessThanOrEqual(2)
})

When('the user hides the trip index', async function (this: TrKipWorld) {
  await this.page.getByRole('button', { name: 'Hide your trips' }).click()
  await expect(this.page.locator('.field-journal')).toBeHidden()
})

Then(
  'the index stays hidden until the user shows it',
  async function (this: TrKipWorld) {
    const show = this.page.getByRole('button', { name: 'Show your trips' })
    await expect(show).toHaveAttribute('aria-expanded', 'false')
    await expect(this.page.locator('.field-journal')).toBeHidden()
    await expect(
      this.page.getByRole('list', { name: 'Trips on the map' }),
    ).toBeVisible()
    await show.click()
    await expect(this.page.locator('[data-trip-id]')).toHaveCount(3)
    await expect(
      this.page.getByRole('region', { name: 'Your trips' }),
    ).toBeVisible()
  },
)
