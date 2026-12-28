/** Issue 419: a person with larger text on the phone uses each screen. */
import { expect, test, type Locator, type Page } from '@playwright/test'
import type { MappedEntities } from '@/domains/trip-data/types/import-types'
import { instantAt } from '@/shared/clock'
import { isMobile } from '@test/helpers/is-mobile'
import { longTrip } from '@test/helpers/long-trip'
import { sampleTrip, seedOf } from '@test/helpers/sample-trip'
import { installSeededDb } from '@test/helpers/seeded-db'

const LISBON = 'Europe/Lisbon'

test.use({
  timezoneId: LISBON,
  hasTouch: true,
  isMobile,
  serviceWorkers: 'block',
})

/** Makes all text larger, as the setting of the phone does. */
async function setTextSize(page: Page, percent: number): Promise<void> {
  await page.addInitScript((size) => {
    const grow = () => {
      const root = document.documentElement as HTMLElement | null
      root?.style.setProperty('font-size', `${size}%`)
    }
    // Firefox has the root of the page already. The others get it later.
    grow()
    new MutationObserver(grow).observe(document, { childList: true })
  }, percent)
}

async function open(
  page: Page,
  trip: MappedEntities,
  percent: number,
): Promise<void> {
  await setTextSize(page, percent)
  await page.route(/^https:/, (route) => route.abort())
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  )
  await installSeededDb(page, seedOf(trip))
  await page.clock.install({ time: instantAt('2027-05-01', '13:30', LISBON) })
  await page.goto('/trips/portugal-sample')
  await expect(page.locator('.day-list')).toBeVisible()
  const size = await page.evaluate(() =>
    Number.parseFloat(getComputedStyle(document.documentElement).fontSize),
  )
  expect(size).toBeCloseTo((16 * percent) / 100, 1)
}

/** The words that a button cuts, breaks or pushes out of the page. */
const badWords = (root: Locator) =>
  root.evaluate((element) => {
    const bad: string[] = []
    const range = document.createRange()
    for (const button of element.querySelectorAll('button, a')) {
      const texts = document.createTreeWalker(button, NodeFilter.SHOW_TEXT)
      for (let text = texts.nextNode(); text; text = texts.nextNode()) {
        for (const word of (text.textContent ?? '').matchAll(/\S+/g)) {
          range.setStart(text, word.index)
          range.setEnd(text, word.index + word[0].length)
          const parts = [...range.getClientRects()]
          if (parts.length === 0) continue
          const box = button.getBoundingClientRect()
          const isWhole = new Set(parts.map((part) => part.top)).size === 1
          const isInside = parts.every(
            ({ left, right }) =>
              left >= box.left - 1 &&
              right <= box.right + 1 &&
              right <= window.innerWidth,
          )
          if (!isWhole || !isInside) bad.push(word[0])
        }
      }
    }
    return bad
  })

for (const [name, width, height, percent, trip] of [
  ['text at 200 percent', 390, 664, 200, sampleTrip],
  ['text at 200 percent on a small phone', 320, 568, 200, sampleTrip],
  ['text at 130 percent', 390, 664, 130, sampleTrip],
  ['text at 130 percent on a small phone', 320, 568, 130, sampleTrip],
  ['a long name on a small phone', 320, 568, 100, longTrip],
  ['a phone held sideways', 664, 390, 100, sampleTrip],
] as const) {
  test.describe(name, () => {
    test.use({ viewport: { width, height } })

    test('the list of days has room before the trip', async ({ page }) => {
      await open(page, trip(), percent)
      // At 200 percent the name of the trip takes the room of the second day.
      const days = percent === 200 ? 1 : 2
      const dayPx = 3.5 * 16 * (percent / 100)
      await expect
        .poll(() =>
          page.getByRole('tabpanel').evaluate((list) => list.clientHeight),
        )
        .toBeGreaterThanOrEqual(days * dayPx - 1)
      // The way back to the map stays.
      await expect(page.getByRole('slider')).toBeInViewport({ ratio: 1 })
    })

    test('a person reaches each stop of an open day', async ({ page }) => {
      await open(page, trip(), percent)
      await page.getByRole('button', { name: /^Day 2\b/ }).tap()
      const stops = page.locator('.open-day__stops button')
      const line = page.locator('.open-day__when')
      for (const stop of [stops.first(), stops.last()]) {
        await stop.scrollIntoViewIfNeeded()
        // The number and the date of the day stay above the list.
        await expect(line).toBeInViewport({ ratio: 1 })
        await stop.tap()
        const card = page.getByRole('dialog')
        await expect(card).toBeVisible()
        await card.getByRole('button', { name: 'Close' }).tap()
        await expect(card).toHaveCount(0)
      }
    })

    test('each word of the tabs stays whole', async ({ page }) => {
      await open(page, trip(), percent)
      expect(await badWords(page.getByRole('tablist'))).toEqual([])
    })

    test('the search stands beside the name of the trip', async ({ page }) => {
      await open(page, trip(), percent)
      const title = page.getByRole('heading', { level: 1 })
      const search = page.getByRole('button', { name: 'Find a place' })
      const [name, sign] = await Promise.all(
        [title, search].map((part) => part.boundingBox()),
      )
      if (!name || !sign) throw new Error('The head of the page is not there')
      expect(sign.y).toBeLessThan(name.y + name.height)
      expect(sign.x).toBeGreaterThanOrEqual(name.x + name.width)
      // Two lines of the name, and a screen reader still says all of it.
      expect(name.height).toBeLessThan(2.5 * 40 * (percent / 100) + 8)
      await expect(title).toHaveText(trip().trip.name)
    })

    test('the lists and the bar keep their words', async ({ page }) => {
      await open(page, trip(), percent)
      const bar = page.getByRole('navigation', { name: 'Main navigation' })
      expect(await badWords(bar)).toEqual([])
      // A word of the long trip fits no line of this phone.
      if (trip === sampleTrip)
        expect(await badWords(page.locator('.day-list'))).toEqual([])

      await bar.getByRole('link', { name: 'Trips' }).tap()
      const row = page.locator('.field-journal__row').first()
      await expect(row).toBeVisible()
      if (trip === sampleTrip) expect(await badWords(row)).toEqual([])
      const map = page.locator('.paper-map')
      const [frame, first] = await Promise.all(
        [map, row].map((part) => part.boundingBox()),
      )
      if (!frame || !first) throw new Error('The page has no map or no trip')
      const end = await map.evaluate(
        (part: HTMLElement) =>
          part.getBoundingClientRect().top +
          Math.max(part.scrollHeight, part.offsetHeight),
      )
      expect(end).toBeLessThanOrEqual(first.y)
    })

    test('the forms keep their words and their room', async ({ page }) => {
      await open(page, trip(), percent)
      await page
        .getByRole('button', { name: /^Edit / })
        .first()
        .tap()
      const form = page.getByRole('dialog', { name: 'Edit trip' })
      await expect(form).toBeVisible()
      expect(await badWords(form)).toEqual([])
      const shares = await form
        .locator('.paper-body')
        .evaluate((fields) => fields.clientHeight / window.innerHeight)
      expect(shares).toBeGreaterThan(0.45)
      await form.getByRole('button', { name: 'Cancel' }).tap()

      await page.getByRole('button', { name: /^Day 2\b/ }).tap()
      const stop = page.locator('.open-day__stops button').first()
      const number = stop.locator('.stop__number > b')
      const disc = await number.evaluate((element) => ({
        height: element.clientHeight,
        line: Number.parseFloat(getComputedStyle(element).lineHeight),
      }))
      expect(disc.height).toBeGreaterThanOrEqual(disc.line)
      await stop.tap()
      await page.getByRole('button', { name: 'Edit', exact: true }).tap()
      const editor = page.getByRole('dialog', { name: 'Edit stop' })
      await expect(editor).toBeVisible()
      // The card of the stop still fades away behind the form.
      const fields = editor.locator('[data-state="editor"]')
      expect(await badWords(fields)).toEqual([])
    })
  })
}
