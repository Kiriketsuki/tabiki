/** Issue 419: a person with larger text on the phone uses each screen. */
import { expect, test, type Locator, type Page } from '@playwright/test'
import type { MappedEntities } from '@/domains/trip-data/types/import-types'
import { instantAt } from '@/shared/clock'
import { sampleDevice } from '@test/helpers/backup-device'
import {
  booking,
  fillPhone,
  flight,
  restore,
  trip as sample,
} from '@test/helpers/filled-trip'
import { isMobile } from '@test/helpers/is-mobile'
import { longTrip } from '@test/helpers/long-trip'
import { previewSample, stubNetwork } from '@test/helpers/real-database'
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

/** The words that a button or column cuts, breaks or pushes out of the page. */
const badWords = (root: Locator, selector = 'button, a') =>
  root.evaluate((element, fields) => {
    const bad: string[] = []
    const range = document.createRange()
    for (const field of element.querySelectorAll(fields)) {
      const texts = document.createTreeWalker(field, NodeFilter.SHOW_TEXT)
      for (let text = texts.nextNode(); text; text = texts.nextNode()) {
        for (const word of (text.textContent ?? '').matchAll(/\S+/g)) {
          range.setStart(text, word.index)
          range.setEnd(text, word.index + word[0].length)
          const parts = [...range.getClientRects()]
          if (parts.length === 0) continue
          const box = field.getBoundingClientRect()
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
  }, selector)

test.describe('windows at 320 pixels with twice the text size', () => {
  test.use({ viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' })
  test.beforeEach(async ({ page }) => {
    await fillPhone(page)
    await setTextSize(page, 200)
    await page.clock.setFixedTime(instantAt('2027-05-13', '13:30', LISBON))
  })

  test('both answers to a restore fit inside the window', async ({ page }) => {
    const { backup, sql } = await sampleDevice()
    try {
      await restore(page, Buffer.from(await backup.create()))
    } finally {
      sql.close()
    }
    const replace = page.getByRole('button', {
      name: 'Replace with the backup',
    })
    await expect(replace).toBeInViewport({ ratio: 1 })
    const answers = page.getByRole('dialog').locator('footer')
    await expect(answers.getByRole('button')).toHaveCount(2)
    expect(await badWords(answers)).toEqual([])
  })

  test('the open window keeps room for a field when the text grows again', async ({
    page,
  }) => {
    await page.goto(sample)
    await page.locator('.open-day__rename').first().press('Enter')
    const dialog = page.getByRole('dialog')
    const name = dialog.getByLabel('Name of the day')
    await expect(name).toBeFocused()
    await expect(name).toBeInViewport({ ratio: 1 })
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '312%'
    })
    // A title can fill the whole window and leave only eight pixels for a field.
    await expect(name).toBeInViewport({ ratio: 1 })
    await expect(name).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
    })
    await page.getByRole('button', { name: 'Find a place' }).press('Enter')
    await page
      .getByRole('button', { name: 'Save map', exact: true })
      .press('Enter')
    const body = dialog.locator('.paper-body')
    await expect(body).toBeVisible()
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '312%'
    })
    await expect
      .poll(() =>
        body.evaluate(
          (el) => el.clientHeight / parseFloat(getComputedStyle(el).lineHeight),
        ),
      )
      .toBeGreaterThanOrEqual(1)
  })

  test('both buttons of a stop keep their words', async ({ page }) => {
    await page.goto(sample)
    await page.locator('.open-day__stops button').first().press('Enter')
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('button', { name: 'Edit' })).toBeVisible()
    expect(await badWords(dialog.locator('footer'))).toEqual([])
  })

  test('the buttons below the plan leave room for the stops and days', async ({
    page,
  }) => {
    await page.goto(sample)
    for (const [view, selector] of [
      ['By hour', '.plan-hour-column__item'],
      ['Whole trip', '[data-overview-day]'],
    ]) {
      await page.getByRole('button', { name: view, exact: true }).press('Enter')
      const first = page.locator(selector).first()
      await first.focus()
      await first.evaluate((el) =>
        el.scrollIntoView({ block: 'center', behavior: 'instant' }),
      )
      await expect
        .poll(() =>
          first.evaluate((el) => {
            const box = el.getBoundingClientRect()
            return el.contains(
              document.elementFromPoint(
                box.x + box.width / 2,
                box.y + box.height / 2,
              ),
            )
          }),
        )
        .toBe(true)
    }
  })

  test('a warning leaves room to type the name of a stop', async ({ page }) => {
    await page.goto(sample + '/today')
    await page
      .getByRole('button', { name: 'Add a stop', exact: true })
      .press('Enter')
    const name = page.getByRole('dialog').getByLabel('Name', { exact: true })
    await expect(name).toBeVisible()
    await page.keyboard.press('Tab')
    await expect(name).toBeFocused()
    await expect
      .poll(() =>
        name.evaluate((field) => {
          const box = field.getBoundingClientRect()
          return (
            document.elementFromPoint(
              box.x + box.width / 2,
              box.y + box.height / 2,
            ) === field
          )
        }),
      )
      .toBe(true)
  })

  test('the name of a ticket fits beside or above its buttons', async ({
    page,
  }) => {
    await page.goto(booking(flight))
    await page
      .getByRole('button', { name: /^Open ticket/ })
      .first()
      .press('Enter')
    const title = page
      .getByRole('dialog')
      .getByRole('heading', { name: 'ticket.pdf' })
    await expect(title).toBeVisible()
    expect(
      await title.evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1)
  })
})

test('a fixed stop and the backup button have room for large words', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await fillPhone(page)
  await setTextSize(page, 312)
  await page.goto(sample + '/today')
  const stop = page.locator('.today-row').filter({ hasText: 'Fixed' }).first()
  await expect(stop).toBeVisible()
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  const name = stop.locator('.today-row__name')
  expect
    .soft(
      await name.evaluate(
        (el) => el.clientWidth / parseFloat(getComputedStyle(el).fontSize),
      ),
    )
    .toBeGreaterThan(3)
  expect
    .soft(await stop.evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeLessThanOrEqual(1)
  await page.goto('/settings')
  const save = page.getByRole('button', {
    name: 'Back up everything',
    exact: true,
  })
  await expect(save).toBeVisible()
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  expect(
    await save.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1)
})

test('the largest phone text leaves the stops and the bottom bar in reach', async ({
  page,
}) => {
  await page.setViewportSize({ width: 414, height: 896 })
  await fillPhone(page)
  await setTextSize(page, 312)
  await page.goto('/')
  const heading = page.getByRole('heading', { name: 'Your trips' })
  await expect(heading).toBeVisible()
  expect(
    await heading.evaluate((el) => {
      const style = getComputedStyle(el)
      return el.clientHeight / parseFloat(style.lineHeight)
    }),
  ).toBeLessThanOrEqual(2.1)
  await page.goto(sample)
  await expect(page.locator('.open-day__stops button').first()).toBeVisible()
  const panel = page.getByRole('tabpanel')
  await expect
    .poll(() => panel.evaluate((el) => el.clientHeight))
    .toBeGreaterThan(135)
  await expect(panel).toBeInViewport({ ratio: 0.95 })
  const trip = page.locator('.trip-detail')
  await expect
    .poll(() =>
      trip.evaluate((el) => {
        const last = el.querySelector('.trip-detail__stage')!
        return (
          el.scrollHeight -
          el.scrollTop -
          (last.getBoundingClientRect().bottom - el.getBoundingClientRect().top)
        )
      }),
    )
    .toBeLessThanOrEqual(2)
  expect(
    await panel.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1)
  await expectBar(page, 4)
})

test('the word Import fits on the first page and in the preview', async ({
  page,
}) => {
  await stubNetwork(page)
  await page.setViewportSize({ width: 320, height: 568 })
  await setTextSize(page, 312)
  await page.goto('/')
  const start = page.locator('.field-journal__actions')
  await expect(start.getByRole('link', { name: 'Import' })).toBeVisible()
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  expect.soft(await badWords(start)).toEqual([])
  await previewSample(page)
  const actions = page.locator('.import-flow__actions')
  await expect(actions.getByRole('button', { name: 'Import' })).toBeVisible()
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  expect(await badWords(actions)).toEqual([])
})

test('a day and its times stay in whole words in the import preview', async ({
  page,
}) => {
  await stubNetwork(page)
  await page.setViewportSize({ width: 320, height: 568 })
  await setTextSize(page, 312)
  await previewSample(page)
  const preview = page.locator('.import-check')
  const day = preview.locator('.paper-row').first()
  await expect(day).toContainText('Arrive in Lisbon')
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await expect(preview.getByText('Everything is fine')).toBeVisible()
  expect.soft(await badWords(preview, '.answer strong')).toEqual([])
  expect.soft(await badWords(day, 'strong, bdi')).toEqual([])
  await day.press('Enter')
  await expect(preview.locator('.stop-row__time').first()).toContainText(
    '09:10',
  )
  expect(
    await badWords(preview, '.stop-row__time, .free-time > small:first-child'),
  ).toEqual([])
})

test.describe('the largest text on a narrow phone', () => {
  test.use({ viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' })
  test.beforeEach(async ({ page }) => {
    await fillPhone(page)
    await setTextSize(page, 312)
    await page.clock.setFixedTime(instantAt('2027-05-13', '13:30', LISBON))
  })

  const fits = async (part: Locator) => {
    await expect(part.first()).toBeVisible()
    const wide = await part.evaluateAll((controls) =>
      controls
        .filter((el) => el.scrollWidth > el.clientWidth + 2)
        .map(
          (el) => el.getAttribute('aria-label') || el.textContent?.slice(0, 32),
        ),
    )
    expect.soft(wide).toEqual([])
  }

  test('the page title keeps each word and grows at least twice as large', async ({
    page,
  }) => {
    for (const path of ['/settings', '/open-file', '/import']) {
      await page.goto(path)
      const title = page.getByRole('heading', { level: 1 })
      await expect(title).toBeVisible()
      await page.evaluate(() => document.fonts.ready.then(() => undefined))
      expect(await badWords(page.getByRole('main'), 'h1'), path).toEqual([])
      const size = await title.evaluate((el) =>
        parseFloat(getComputedStyle(el).fontSize),
      )
      expect(size).toBeGreaterThanOrEqual(64)
    }
  })

  test('the years and the kinds of stops keep their words', async ({
    page,
  }) => {
    await page.goto('/')
    await page.getByRole('button', { name: /Filters and years/ }).press('Enter')
    await fits(page.locator('.waveform__zoom'))
    await page.goto(sample)
    await page
      .getByRole('button', { name: 'Add stop', exact: true })
      .press('Enter')
    const kinds = page.getByRole('group', { name: 'Kind of stop' })
    await fits(kinds.getByRole('button'))
  })

  test('the next time and the search fit inside their buttons', async ({
    page,
  }) => {
    await page.goto(sample)
    const stop = page.locator('.stop[data-mark="next"]')
    await expect(stop).toBeVisible()
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    await fits(stop)
    const ring = await stop.locator('.stop__ring').boundingBox()
    const time = await stop.locator('.stop__start').boundingBox()
    expect(ring!.x + ring!.width).toBeLessThanOrEqual(time!.x)

    // A person can change the text size with the trip still open.
    for (const size of [200, 312]) {
      await page.evaluate((percent) => {
        document.documentElement.style.fontSize = percent + '%'
      }, size)
      await expect
        .poll(() => stop.evaluate((el) => el.scrollWidth - el.clientWidth))
        .toBeLessThanOrEqual(2)
    }
    await page.getByRole('button', { name: 'Find a place' }).press('Enter')
    const search = page.getByRole('button', { name: 'Search', exact: true })
    await expect(search).toBeEnabled()
    await fits(search)
  })

  test('the menu, the booking and the warning fit across the page', async ({
    page,
  }) => {
    await page.goto('/')
    await page
      .getByRole('button', { name: /New trip or import/ })
      .press('Enter')
    const bar = page.getByRole('navigation', { name: 'Main navigation' })
    await fits(bar)
    await fits(bar.getByRole('button'))
    await page.goto(booking('new'))
    await fits(page.getByRole('button', { name: 'Save booking' }))
    await page.goto(sample + '/today')
    await page
      .getByRole('button', { name: 'Add a stop', exact: true })
      .press('Enter')
    await fits(page.getByRole('dialog').locator('.paper-actions'))
    await fits(page.getByRole('dialog').getByRole('button'))
  })

  test('the next booking and the hours show their names and times', async ({
    page,
  }) => {
    await page.goto(sample + '?sheet=bookings')
    await fits(page.locator('.bookings-tab__next-name'))
    await fits(page.locator('.bookings-tab__row'))
    await page.getByRole('tab', { name: 'plan' }).press('Enter')
    await page
      .getByRole('button', { name: 'By hour', exact: true })
      .press('Enter')
    await fits(page.locator('.plan-hour-column__item-name'))
    await expect
      .poll(() =>
        page
          .locator('.plan-hour-column__item')
          .evaluateAll(
            (stops) =>
              stops.filter((el) => el.scrollHeight > el.clientHeight + 2)
                .length,
          ),
      )
      .toBe(0)
  })

  test('a day name and both choices stay in reach', async ({ page }) => {
    await page.goto(sample)
    await page.locator('.open-day__rename').first().press('Enter')
    const dialog = page.getByRole('dialog')
    const name = dialog.getByLabel('Name of the day')
    await name.focus()
    await expect(name).toBeInViewport({ ratio: 1 })
    const save = dialog.getByRole('button', { name: 'Save', exact: true })
    await name.fill('A day in Lisbon')
    await save.focus()
    await expect(save).toBeInViewport({ ratio: 1 })
    await page.keyboard.press('Escape')
    const question = dialog.getByRole('group', {
      name: 'Leave without saving?',
    })
    await expect(
      question.getByRole('button', { name: 'Keep writing' }),
    ).toBeFocused()
    expect(await badWords(question)).toEqual([])
  })

  test('a question leaves room for the link back to bookings', async ({
    page,
  }) => {
    await page.goto(booking(flight))
    await page.getByRole('button', { name: 'Edit', exact: true }).press('Enter')
    await page
      .getByLabel('Name', { exact: true })
      .first()
      .fill('Flight to Portugal')
    await page.getByRole('button', { name: 'Cancel' }).press('Enter')
    const question = page.getByRole('group', { name: 'Leave without saving?' })
    await expect(
      question.getByRole('button', { name: 'Keep writing' }),
    ).toBeFocused()
    expect(await badWords(question)).toEqual([])
    const back = page.getByRole('link', { name: 'Back to bookings' })
    await back.focus()
    await expect
      .poll(() =>
        back.evaluate((link) => {
          const box = link.getBoundingClientRect()
          return link.contains(
            document.elementFromPoint(
              box.x + box.width / 2,
              box.y + box.height / 2,
            ),
          )
        }),
      )
      .toBe(true)
  })

  test('the two lists and both answers fit in the restore window', async ({
    page,
  }) => {
    const { backup, sql } = await sampleDevice()
    try {
      await restore(page, Buffer.from(await backup.create()))
    } finally {
      sql.close()
    }
    const dialog = page.getByRole('dialog')
    await fits(dialog.getByRole('region', { name: 'Backup comparison' }))
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    expect
      .soft(await badWords(dialog, 'header > h2, header > span'))
      .toEqual([])
    await fits(dialog.locator('footer'))
    const replace = dialog.getByRole('button', {
      name: 'Replace with the backup',
    })
    await expect(replace).toBeEnabled()
    const keep = dialog.getByRole('button', { name: 'Keep my trip' })
    await keep.focus()
    await expect(keep).toBeInViewport({ ratio: 1 })
    await page.keyboard.press('Tab')
    await expect(replace).toBeFocused()
    await expect(replace).toBeInViewport({ ratio: 1 })
    // Firefox can leave part of a button out of sight on direct focus too.
    await keep.focus()
    await replace.focus()
    await expect(replace).toBeInViewport({ ratio: 1 })
  })
})

async function expectBar(page: Page, count: number): Promise<void> {
  const bar = page.getByRole('navigation', { name: 'Main navigation' })
  const controls = bar.getByRole('link').or(bar.getByRole('button'))
  await expect(controls).toHaveCount(count)
  for (const control of await controls.all()) {
    await expect(control).toBeInViewport({ ratio: 1 })
  }
}

test('Reload leaves both warnings in sight at the usual size', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await stubNetwork(page)
  await page.addInitScript(() => {
    // The app lost a page and cannot open the database on its next start.
    Object.assign(window, {
      Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' },
    })
    localStorage.setItem('tabiki:unsaved-words', '1')
  })
  await page.goto('/')
  const reload = page.getByRole('button', { name: 'Reload' })
  await expect(reload).toBeVisible()
  await expect(page.locator('.lost-words')).toBeInViewport({ ratio: 1 })
  const words = page.locator('.database-failed p')
  await expect(words).toBeInViewport({ ratio: 1 })
  const bottom = await words.evaluate((el) => el.getBoundingClientRect().bottom)
  expect((await reload.boundingBox())!.y).toBeGreaterThanOrEqual(bottom)
  await expectBar(page, 3)
})

test.describe('notices at 320 pixels with twice the text size', () => {
  test.use({ viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' })

  test('the message about the database leaves room for the bar', async ({
    page,
  }) => {
    await stubNetwork(page)
    await setTextSize(page, 200)
    await page.route('**/*.wasm', (route) => route.abort())
    await page.goto('/')
    const reload = page.getByRole('button', { name: 'Reload' })
    await expect(reload).toBeVisible()
    await expectBar(page, 3)
    await expect(reload).toBeInViewport({ ratio: 1 })
    // A person with keys can read the whole message before choosing Reload.
    const notices = page.getByRole('region', { name: 'Notices' })
    await notices.focus()
    await page.keyboard.press('End')
    await expect
      .poll(() => notices.evaluate((el) => el.scrollTop))
      .toBeGreaterThan(0)
    await page.keyboard.press('Tab')
    await expect(reload).toBeFocused()
    await expect(reload).toBeInViewport({ ratio: 1 })
  })

  test('the two notices leave the page and its bar in reach', async ({
    page,
  }) => {
    await fillPhone(page)
    await setTextSize(page, 200)
    await page.goto('/settings')
    await expect(page.getByRole('button', { name: 'Restore' })).toBeVisible()
    await page.evaluate(() => {
      window.dispatchEvent(
        new Event('beforeinstallprompt', { cancelable: true }),
      )
      window.dispatchEvent(new Event('offline'))
    })
    const dismiss = page.getByRole('button', { name: 'Not now' })
    await expect(dismiss).toBeVisible()
    await expect(page.locator('.offline-banner')).toBeVisible()
    await expectBar(page, 4)
    expect(
      await page.getByRole('main').evaluate((el) => el.clientHeight),
    ).toBeGreaterThan(90)
    await expect(
      page.getByRole('button', { name: 'Install', exact: true }),
    ).toBeInViewport({ ratio: 1 })
    await expect(dismiss).toBeInViewport({ ratio: 1 })
    await dismiss.focus()
    await expect(dismiss).toBeInViewport({ ratio: 1 })
    await page.keyboard.press('Enter')
    await expect(dismiss).toHaveCount(0)
    await expectBar(page, 4)
  })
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
