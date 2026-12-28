/**
 * Takes the pictures for the stores and the README from the built app.
 * docs/stores/README.md tells how to run it. Each picture shows the made-up trip.
 */
import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { instantAt } from '@/shared/clock'
import { sampleTrip, seedOf } from '@test/helpers/sample-trip'
import { installSeededDb } from '@test/helpers/seeded-db'

const LISBON = 'Europe/Lisbon'
const TRIP = '/trips/portugal-sample'

/** Width and height of the page, and how many pixels of the picture one of them is. */
const SIZES = {
  readme: { width: 390, height: 844, density: 2 },
  // 1320 by 2868, the largest size of an iPhone. Apple makes the others from it.
  iphone: { width: 440, height: 956, density: 3 },
  // 2064 by 2752. Apple asks for it, because the app also runs on an iPad.
  ipad: { width: 1032, height: 1376, density: 2 },
  // 1080 by 1920, the size that Google asks for its large places.
  android: { width: 360, height: 640, density: 3 },
} as const

interface Scene {
  readonly name: string
  readonly path: string
  readonly time: string
  readonly colorScheme?: 'light' | 'dark'
  readonly ready: (page: Page) => Promise<void>
}

const sees = (page: Page, text: string | RegExp) =>
  expect(page.getByText(text).first()).toBeVisible()

const SCENES: readonly Scene[] = [
  {
    name: '1-today',
    path: `${TRIP}/today`,
    time: '09:00',
    ready: (page) => sees(page, 'Jerónimos Monastery'),
  },
  {
    name: '2-plan',
    path: TRIP,
    time: '09:00',
    ready: (page) => sees(page, 'Jerónimos Monastery'),
  },
  {
    name: '3-bookings',
    path: `${TRIP}?sheet=bookings`,
    time: '09:00',
    ready: (page) => sees(page, 'Sample House Lisbon'),
  },
  {
    name: '4-budget',
    path: `${TRIP}?sheet=budget`,
    time: '09:00',
    ready: (page) => sees(page, 'Hotels'),
  },
  {
    name: '5-night',
    path: TRIP,
    time: '19:20',
    colorScheme: 'dark',
    ready: (page) => sees(page, 'Jerónimos Monastery'),
  },
]

const NOW = '2027-01-01T00:00:00.000Z'
const MADE_UP_BUDGET = {
  flights: 900,
  hotels: 1000,
  food: 500,
  activities: 300,
  misc: 200,
}

function seed() {
  const trip = sampleTrip()
  return {
    ...seedOf(trip),
    budget_plans: [
      {
        id: 'plan',
        trip_id: trip.trip.id,
        home_currency: 'EUR',
        total_amount: 2900,
        created_at: NOW,
        updated_at: NOW,
      },
    ],
    budget_categories: Object.entries(MADE_UP_BUDGET).map(
      ([category, allocated_amount]) => ({
        id: `plan-${category}`,
        plan_id: 'plan',
        category,
        allocated_amount,
        currency: 'EUR',
      }),
    ),
  }
}

/** The map draws its streets after the page is ready. */
async function mapIsDrawn(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(3_000)
}

for (const [size, { width, height, density }] of Object.entries(SIZES)) {
  test.describe(size, () => {
    for (const scene of SCENES) {
      test(scene.name, async ({ browser, baseURL }) => {
        const context = await browser.newContext({
          baseURL,
          viewport: { width, height },
          deviceScaleFactor: density,
          colorScheme: scene.colorScheme ?? 'light',
          hasTouch: true,
          isMobile: true,
          timezoneId: LISBON,
          serviceWorkers: 'block',
        })
        const page = await context.newPage()
        await installSeededDb(page, seed())
        await page.clock.install({
          time: instantAt('2027-05-11', scene.time, LISBON),
        })
        await page.goto(scene.path)
        await scene.ready(page)
        // The large page shows the list of days from its start.
        if (size === 'ipad') {
          await page
            .locator('[role="tabpanel"]')
            .evaluateAll((lists) =>
              lists.forEach((list) => list.scrollTo(0, 0)),
            )
        }
        await mapIsDrawn(page)
        await page.screenshot({
          path: `pictures/${size}/${scene.name}.png`,
          animations: 'disabled',
        })
        await context.close()
      })
    }
  })
}

/** The wide picture at the top of the page in Google Play. Google cuts its edges. */
test('google: the wide picture', async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1024, height: 500 },
  })
  const page = await context.newPage()
  const picture = (name: string) => {
    const file = readFileSync(`pictures/android/${name}.png`)
    return `data:image/png;base64,${file.toString('base64')}`
  }
  // The page of the app brings its font and its colours.
  await page.goto('/')
  await page.setContent(`
    <style>
      @font-face {
        font-family: 'Tabiki Hand';
        src: url('/fonts/tabiki-hand.woff2');
      }
      body {
        margin: 0;
        height: 500px;
        overflow: hidden;
        display: grid;
        grid-template-columns: 1fr 230px 230px;
        gap: 32px;
        padding-inline: 96px 64px;
        box-sizing: border-box;
        background: #f8f3e4;
        color: #172f36;
        font-family: 'Tabiki Hand';
      }
      h1 { margin: 150px 0 0; font-size: 92px; font-weight: 400; line-height: 1; }
      p { margin: 16px 0 0; font-size: 30px; line-height: 1.25; }
      img { width: 230px; margin-top: 64px; border: 3px solid #476167; }
      img:last-child { margin-top: 112px; }
    </style>
    <div><h1>Tabiki</h1><p>The plan of your trip,<br />on each phone</p></div>
    <img src="${picture('1-today')}" />
    <img src="${picture('5-night')}" />
  `)
  await page.evaluate(() => document.fonts.ready)
  await page.waitForLoadState('networkidle')
  await page.screenshot({ path: 'pictures/google-wide.png' })
  await context.close()
})
