/**
 * Issue 533: "New trip" asks "Where to?", and the map opens there. The places come from a
 * list inside Tabiki, so the question also works without a signal. These tests use the
 * real database and the real list.
 */
import { expect, test, type Page } from '@playwright/test'
import { isMobile } from '@test/helpers/is-mobile'
import { restingCamera } from '@test/helpers/map-camera'
import { importSample, stubNetwork } from '@test/helpers/real-database'

// WebKit on Windows needs up to ten seconds to read the real database.
const SLOW = { timeout: 30_000 }
const KYOTO = { lat: 35.01, lng: 135.77 }
/** The keyboard of a phone covers about this much of the screen. */
const KEYBOARD = 290
const PORTO = '    lat: 41.1579\n    lng: -8.6291\n'

const dialogOf = (page: Page) => page.getByRole('dialog', { name: 'New trip' })
const hitsOf = (page: Page) =>
  page.getByRole('list', { name: 'Places' }).getByRole('button')
const markersOf = (page: Page) => page.getByTestId('destination-marker')

async function openForm(page: Page): Promise<void> {
  await page
    .getByRole('button', { name: 'New trip', exact: true })
    .first()
    .tap(SLOW)
  await dialogOf(page).getByLabel('Name').fill('Spring')
}

async function choose(page: Page, label: string, text: string): Promise<void> {
  await dialogOf(page).getByLabel(label).fill(text)
  await hitsOf(page).first().tap()
}

async function create(page: Page): Promise<void> {
  await dialogOf(page).getByRole('button', { name: 'Create trip' }).tap()
  await page.waitForURL(/\/trips\//)
}

test.describe('The goal of a trip', () => {
  test.describe.configure({ timeout: 90_000 })
  test.use({
    viewport: { width: 390, height: 664 },
    hasTouch: true,
    isMobile,
    serviceWorkers: 'block',
  })
  test.beforeEach(({ page }) => stubNetwork(page))

  test('a new trip opens on its goal', async ({ page }) => {
    await page.goto('/')
    await openForm(page)
    await dialogOf(page).getByLabel('Where to?').fill('kyo')
    await expect(hitsOf(page).first()).toHaveText(/^\s*Kyoto\s*Japan\s*$/)
    await hitsOf(page).first().tap()
    await expect(hitsOf(page)).toHaveCount(0)
    await create(page)

    await expect(markersOf(page)).toHaveCount(1, SLOW)
    await expect(markersOf(page)).toHaveAttribute('aria-label', 'Kyoto')
    const camera = await restingCamera(page)
    expect(camera.lat).toBeCloseTo(KYOTO.lat, 0)
    expect(camera.lng).toBeCloseTo(KYOTO.lng, 0)
    expect(camera.zoom).toBeGreaterThan(8)
  })

  test('a round trip shows all its places', async ({ page }) => {
    await page.goto('/')
    await openForm(page)
    await choose(page, 'Where to?', 'Kyoto')
    const more = dialogOf(page).getByRole('button', {
      name: 'Add another place',
    })
    await more.tap()
    await expect(dialogOf(page).getByLabel('Where else?')).toBeFocused()
    await choose(page, 'Where else?', 'Osaka')
    await more.tap()
    await choose(page, 'Where else?', 'kanazawa')
    await dialogOf(page).getByRole('button', { name: 'Remove Osaka' }).tap()
    await create(page)

    await expect(markersOf(page)).toHaveCount(2, SLOW)
    await restingCamera(page)
    for (const name of ['Kyoto', 'Kanazawa'])
      await expect(page.getByLabel(name, { exact: true })).toBeInViewport()
  })

  test('the results stay above the keyboard', async ({ page }) => {
    await page.goto('/')
    await openForm(page)
    const field = dialogOf(page).getByLabel('Where to?')
    await field.fill('san')
    await expect(hitsOf(page)).toHaveCount(5)
    const free = page.viewportSize()!.height - KEYBOARD
    await expect
      .poll(async () => {
        const box = (await hitsOf(page).nth(3).boundingBox())!
        return box.y + box.height
      })
      .toBeLessThanOrEqual(free)
    expect((await field.boundingBox())!.y).toBeGreaterThan(0)
  })

  test('words that are not in the list stay a goal without a place', async ({
    page,
  }) => {
    await page.goto('/')
    await openForm(page)
    await dialogOf(page).getByLabel('Where to?').fill('The old farm of Ana')
    await create(page)
    await page.getByRole('button', { name: 'Edit Spring' }).tap(SLOW)
    const list = page.getByRole('region', { name: 'Destinations' })
    await expect(list.locator('.paper-row')).toContainText([
      /The old farm of Ana.*Not on the map/s,
    ])
    await expect(markersOf(page)).toHaveCount(0)
  })

  test('"Done" on the keyboard keeps the words of the person', async ({
    page,
  }) => {
    await page.goto('/')
    await openForm(page)
    const goals = dialogOf(page).locator('.goal-field__goals li')
    const field = dialogOf(page).getByLabel('Where to?')
    // The list offers a town in Spain for this quarter of Lisbon.
    await field.fill('Alfama')
    await expect(hitsOf(page).first()).toBeVisible()
    await field.press('Enter')
    await expect(goals).toHaveText([/Alfama\s*Not on the map/])
    await goals.getByRole('button', { name: 'Remove Alfama' }).tap()
    await field.fill('zurich')
    await expect(hitsOf(page).first()).toBeVisible()
    await field.press('Enter')
    await expect(goals).toHaveText([/Zurich\s*Switzerland/])
    await expect(dialogOf(page)).toBeVisible()
  })

  test('a trip without an answer shows the world', async ({ page }) => {
    await page.goto('/')
    await openForm(page)
    await create(page)
    await expect(page.getByText('0 stops').first()).toBeVisible(SLOW)
    expect((await restingCamera(page)).zoom).toBeLessThan(2)
  })

  test('an old destination gets its place only after a tap', async ({
    page,
  }) => {
    await importSample(page, (file, text) =>
      file === 'trip.trkip' ? text.replace(PORTO, '') : text,
    )
    await page.getByRole('button', { name: 'Edit Portugal Sample' }).tap(SLOW)
    const list = page.getByRole('region', { name: 'Destinations' })
    const row = list.locator('.paper-row', { hasText: 'Porto' })
    await row.tap()
    await expect(hitsOf(page).first()).toContainText('Porto')
    await expect(row).toContainText('Not on the map')
    await expect(list.getByLabel('Place on the map')).toHaveValue('')
    await hitsOf(page).first().tap()
    await expect(row).toContainText('Portugal')
    await expect(list.getByLabel('Place on the map')).toHaveValue(/^41\.1/)
    await page.getByRole('button', { name: 'Save', exact: true }).tap()
    await expect(markersOf(page)).toHaveCount(2, SLOW)
  })

  test.describe('on a German phone', () => {
    test.use({ locale: 'de-DE' })

    test('the German names come with a signal and stay', async ({
      page,
      browserName,
    }) => {
      const address = '**/places/de.txt'
      await page.route(address, (route) => route.abort())
      await page.goto('/')
      await openForm(page)
      const field = dialogOf(page).getByLabel('Where to?')
      await field.fill('Copenhagen')
      await expect(hitsOf(page).first()).toContainText('Denmark')
      await field.fill('Mailand')
      await expect(hitsOf(page).filter({ hasText: 'Italy' })).toHaveCount(0)

      await page.unroute(address)
      await page.reload()
      const answer = page.waitForResponse(address)
      await openForm(page)
      expect((await answer).ok()).toBe(true)
      await expect(async () => {
        await field.fill('')
        await field.fill('Mailand')
        await expect(hitsOf(page).first()).toHaveText(
          /^\s*Mailand\s*Milan, Italy\s*$/,
          { timeout: 500 },
        )
      }).toPass()

      // Without a service worker, a new page load empties the caches of WebKit.
      if (browserName === 'webkit') return
      await page.route(address, (route) => route.abort())
      await page.reload()
      await openForm(page)
      await expect(async () => {
        await field.fill('')
        await field.fill('Mailand')
        await expect(hitsOf(page).first()).toContainText('Milan', {
          timeout: 500,
        })
      }).toPass()
    })
  })
})

test.describe('The goal of a trip without a signal', () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile })

  test('a new trip finds its goal', async ({ page, context }) => {
    await page.goto('/')
    await page.waitForFunction(
      () => navigator.serviceWorker.controller !== null,
    )
    // Opening the planner form once online caches the places list for flight mode.
    await openForm(page)
    await page.waitForFunction(async () => {
      const cache = await caches.open('tabiki-planner-files')
      const keys = await cache.keys()
      return keys.some(({ url }) => /\/assets\/places-[\w-]+\.js$/.test(url))
    })
    await context.setOffline(true)
    const later = await context.newPage()
    await later.goto('/')
    await openForm(later)
    await choose(later, 'Where to?', 'kyoto')
    await create(later)
    await expect(markersOf(later)).toHaveAttribute('aria-label', 'Kyoto', SLOW)
  })
})
