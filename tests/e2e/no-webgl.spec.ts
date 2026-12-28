/** Issue 484: a phone that cannot draw a map says so, and its plan works. */
import { expect, test, type Page } from '@playwright/test'
import { instantAt } from '@/shared/clock'
import { isMobile } from '@test/helpers/is-mobile'
import { serveTiles } from '@test/helpers/map-tiles'
import { sampleTrip, seedOf } from '@test/helpers/sample-trip'
import { installSeededDb } from '@test/helpers/seeded-db'

const LISBON = 'Europe/Lisbon'
const WORDS = 'This phone cannot draw the map. Your plan works without it.'

test.use({
  timezoneId: LISBON,
  viewport: { width: 390, height: 664 },
  hasTouch: true,
  isMobile,
  serviceWorkers: 'block',
  // Chromium has a switch for it. The other browsers get the same answer below.
  launchOptions: async ({ browserName }, use) => {
    await use(browserName === 'chromium' ? { args: ['--disable-3d-apis'] } : {})
  },
})

async function open(page: Page, path: string, isEmpty = false): Promise<void> {
  await page.addInitScript(() => {
    const { getContext } = HTMLCanvasElement.prototype
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      kind: string,
      ...rest: unknown[]
    ) {
      return kind.startsWith('webgl')
        ? null
        : Reflect.apply(getContext, this, [kind, ...rest])
    } as typeof getContext
  })
  await serveTiles(page)
  await installSeededDb(page, isEmpty ? {} : seedOf(sampleTrip()))
  // On a day of the trip, the start page is Today and not the list.
  await page.clock.install({
    time: instantAt(
      path === '/' ? '2027-04-01' : '2027-05-14',
      '13:05',
      LISBON,
    ),
  })
  await page.goto(path)
}

async function expectSmallNote(page: Page): Promise<void> {
  const note = page.getByText(WORDS)
  await expect(note).toBeVisible()
  await expect(note).toHaveCount(1)
  expect((await note.boundingBox())!.height).toBeLessThan(90)
  await expect(page.getByText(/Reload/)).toHaveCount(0)
  await expect(page.getByText(/^Save the map/)).toHaveCount(0)
  await expect(page.locator('.maplibregl-canvas')).toHaveCount(0)
}

test('your trips says it above the list', async ({ page, browserName }) => {
  await open(page, '/')
  await expectSmallNote(page)
  await expect(page.locator('[data-trip-id="portugal-sample"]')).toBeInViewport(
    { ratio: 1 },
  )
  await page.screenshot({ path: `pictures/484-trips-${browserName}.png` })
})

test('an empty app keeps its first actions', async ({ page }) => {
  await open(page, '/', true)
  await expectSmallNote(page)
  await expect(
    page.getByRole('button', { name: 'New trip', exact: true }),
  ).toBeInViewport({ ratio: 1 })
})

test('a trip says it, and the plan gets the space', async ({
  page,
  browserName,
}) => {
  await open(page, '/trips/portugal-sample')
  await expectSmallNote(page)
  const plan = (await page.getByRole('tabpanel').boundingBox())!
  expect(plan.height).toBeGreaterThan(0.45 * 664)
  await expect(page.locator('[data-mark="next"]')).toBeInViewport()
  await page.screenshot({ path: `pictures/484-trip-${browserName}.png` })

  await page.locator('[data-item-id="checkin-porto"]').tap()
  await expect(
    page.getByRole('dialog', { name: 'Check in at Sample House Porto' }),
  ).toBeVisible()
})

test('Today says it and offers no map to save', async ({
  page,
  browserName,
}) => {
  await open(page, '/trips/portugal-sample/today')
  await page.clock.runFor(1_500)
  await expectSmallNote(page)
  await page.getByText(WORDS).scrollIntoViewIfNeeded()
  await page.screenshot({ path: `pictures/484-today-${browserName}.png` })
})
