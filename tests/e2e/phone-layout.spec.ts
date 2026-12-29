/**
 * Issue 6: every control stays visible and easy to tap on a phone.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { devices, type Locator, type Page } from '@playwright/test'
import { zipSync } from 'fflate'
import { test, expect } from './fixtures'
import { isMobile } from '@test/helpers/is-mobile'

const PHONES = [
  { width: 390, height: 664 },
  { width: 360, height: 640 },
] as const
const TAP_TARGET = 44
const SAMPLE_DIR = join(process.cwd(), 'tests/fixtures/portugal-sample')

function sampleZip(): Buffer {
  const files = Object.fromEntries(
    readdirSync(SAMPLE_DIR).map((name) => [
      name,
      new Uint8Array(readFileSync(join(SAMPLE_DIR, name))),
    ]),
  )
  return Buffer.from(zipSync(files))
}

/** Scrolls the control as little as a browser does, then hit-tests its edges. */
async function expectUncovered(control: Locator): Promise<void> {
  await expect(control).toBeVisible()
  await expect
    .poll(() =>
      control.evaluate((element) => {
        element.scrollIntoView({ block: 'nearest', behavior: 'instant' })
        const box = element.getBoundingClientRect()
        // The corners of a round button are empty, so test the middle of each edge.
        const points = [
          [0.5, 0.5],
          [0.1, 0.5],
          [0.9, 0.5],
          [0.5, 0.1],
          [0.5, 0.9],
        ].map(([x, y]) => [box.left + box.width * x, box.top + box.height * y])
        return points.filter(([x, y]) => {
          const hit = document.elementFromPoint(x, y)
          return hit === null || !element.contains(hit)
        }).length
      }),
    )
    .toBe(0)
}

async function expectTapTarget(control: Locator): Promise<void> {
  // A control that scales in reaches its full size only after the animation.
  await expect(async () => {
    const box = await control.boundingBox()
    expect(box?.width).toBeGreaterThanOrEqual(TAP_TARGET)
    expect(box?.height).toBeGreaterThanOrEqual(TAP_TARGET)
  }).toPass({ timeout: 5000 })
}

async function expectInsideWidth(page: Page, control: Locator): Promise<void> {
  const box = await control.boundingBox()
  if (!box) throw new Error('Control has no dimensions')
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width)
}

/** Drags one finger. Unlike scrollIntoView, it proves that a person can scroll. */
async function swipe(page: Page, yDistance: number): Promise<void> {
  const session = await page.context().newCDPSession(page)
  const { width, height } = page.viewportSize()!
  // Keep the finger on screen. A synthetic scroll can leave even a plain box still.
  const start = height / 2
  const end = Math.max(1, Math.min(height - 1, start + yDistance))
  const steps = 12
  const touch = (type: 'touchStart' | 'touchMove', y: number) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: [{ x: width / 2, y }],
    })

  try {
    await touch('touchStart', start)
    for (let step = 1; step <= steps; step++) {
      await touch('touchMove', start + ((end - start) * step) / steps)
    }
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    })
  } finally {
    await session.detach()
  }
}

const plusButton = (page: Page) =>
  page.getByRole('button', { name: 'New trip or import' })

for (const viewport of PHONES) {
  test.describe(`Phone layout at ${viewport.width} by ${viewport.height}`, () => {
    test.use({
      viewport,
      hasTouch: true,
      isMobile,
      userAgent: devices['Pixel 7'].userAgent,
    })

    test('the + button stays inside the tab bar', async ({ emptyPage }) => {
      await emptyPage.goto('/settings')
      const bar = await emptyPage.locator('.tab-bar').boundingBox()
      const plus = await plusButton(emptyPage).boundingBox()
      if (!bar || !plus) throw new Error('Tab bar has no dimensions')
      expect(plus.y).toBeGreaterThanOrEqual(bar.y)
      expect(plus.y + plus.height).toBeLessThanOrEqual(bar.y + bar.height)
      await expectTapTarget(plusButton(emptyPage))

      await plusButton(emptyPage).tap()
      await emptyPage.getByRole('button', { name: 'Import a trip' }).tap()
      await expect(emptyPage).toHaveURL(/\/import$/)
    })

    test('each heading of the settings has the font of the text', async ({
      emptyPage,
    }) => {
      await emptyPage.goto('/settings')
      const headings = emptyPage.locator('.settings :is(h1, h2)')
      await expect(headings.first()).toBeVisible()
      const fonts = await headings.evaluateAll((all) =>
        all.map((heading) => getComputedStyle(heading).fontFamily),
      )
      const text = await emptyPage
        .locator('body')
        .evaluate((body) => getComputedStyle(body).fontFamily)
      expect(new Set(fonts)).toEqual(new Set([text]))
    })

    test('no settings control hides behind the + button', async ({
      emptyPage,
    }) => {
      await emptyPage.goto('/settings')
      await expectUncovered(emptyPage.getByRole('combobox'))
      await expectUncovered(
        emptyPage.getByRole('button', { name: 'Delete all trips' }),
      )
      await expectTapTarget(emptyPage.getByRole('combobox'))
      const segments = emptyPage.locator('.settings [aria-pressed]')
      await expect(segments).toHaveCount(5)
      for (const segment of await segments.all()) await expectTapTarget(segment)
    })

    test('all import tabs fit, and only a file needs no Next button', async ({
      emptyPage,
    }) => {
      await emptyPage.goto('/import')
      for (const name of ['File', 'Text']) {
        const tab = emptyPage.getByRole('button', { name, exact: true })
        await expectInsideWidth(emptyPage, tab)
        await expectUncovered(tab)
        await expectTapTarget(tab)
        await tab.tap()
        if (name === 'File') {
          await expectTapTarget(
            emptyPage.getByRole('button', { name: /Choose a file/ }),
          )
        }
        const next = emptyPage.getByRole('button', { name: 'Next' })
        await expect(next).toHaveCount(name === 'File' ? 0 : 1)
        if (name !== 'File') await expectUncovered(next)
      }
    })

    test('"New" in the import opens the form of a new trip', async ({
      emptyPage,
    }) => {
      await emptyPage.goto('/import')
      await emptyPage.getByRole('button', { name: 'Text', exact: true }).tap()
      await emptyPage.getByRole('textbox').fill('type: trip')
      const choice = emptyPage.getByRole('button', { name: 'New', exact: true })
      await expectInsideWidth(emptyPage, choice)
      await expectUncovered(choice)
      await expectTapTarget(choice)
      await choice.tap()

      const form = emptyPage.getByRole('dialog')
      await expect(
        form.getByRole('heading', { name: 'New trip' }),
      ).toBeVisible()
      await form.getByRole('button', { name: 'Cancel' }).tap()
      await expect(form).toHaveCount(0)
      await expect(choice).toBeFocused()
      await expect(emptyPage.getByRole('textbox')).toHaveValue('type: trip')

      await choice.tap()
      await form.getByLabel('Name').fill('Porto in May')
      await form.getByRole('button', { name: 'Create trip' }).tap()
      await expect(
        emptyPage.getByRole('heading', { name: 'Porto in May' }),
      ).toBeVisible()
    })

    test('no day in the import preview hides behind the + button', async ({
      emptyPage,
    }) => {
      await emptyPage.goto('/import')
      await emptyPage.locator('input[type=file]').setInputFiles({
        name: 'portugal-sample.zip',
        mimeType: 'application/zip',
        buffer: sampleZip(),
      })

      const days = emptyPage.getByRole('button', { name: /^Open / })
      await expect(days).toHaveCount(7)
      for (const day of await days.all()) await expectUncovered(day)
      await expectUncovered(
        emptyPage.getByRole('button', { name: 'Import', exact: true }),
      )

      await emptyPage.getByRole('button', { name: 'Back' }).tap()
      await expect(
        emptyPage.getByRole('button', { name: /Choose a file/ }),
      ).toBeVisible()
    })

    test('a new user reads how to start, not a filter message', async ({
      emptyPage,
    }) => {
      await emptyPage.goto('/')
      const journal = emptyPage.getByRole('region', { name: 'Your trips' })
      await expect(journal.getByText(/^No trips yet\./)).toBeVisible()
      await expect(journal.getByText(/match these filters/)).toHaveCount(0)
    })

    test('a link to a missing trip says so and leads back', async ({
      emptyPage,
    }) => {
      await emptyPage.goto('/trips/no-such-trip')
      await expect(
        emptyPage.getByRole('heading', { name: 'This trip did not open' }),
      ).toBeVisible()
      await expect(
        emptyPage.getByRole('region', { name: 'Plan and bookings' }),
      ).toHaveCount(0)
      await expect(
        emptyPage.getByRole('heading', { name: 'no-such-trip', exact: true }),
      ).toHaveCount(0)
      const back = emptyPage.getByRole('link', { name: 'See all trips' })
      await expectTapTarget(back)
      await back.tap()
      await expect(emptyPage).toHaveURL(/\/$/)
    })

    test('the full trip sheet keeps its handle on the screen', async ({
      seededPage,
    }) => {
      await seededPage.goto('/trips/japan-2026')
      const handle = seededPage.getByRole('slider', {
        name: 'Drag to change the height',
      })
      await handle.press('ArrowUp')
      await expect(handle).toHaveAttribute('aria-valuenow', '100')
      await expectUncovered(handle)
      await expectUncovered(seededPage.getByRole('tab', { name: 'plan' }))
    })

    test('the plan keeps clear of both screen edges', async ({
      seededPage,
    }) => {
      await seededPage.goto('/trips/japan-2026')
      const sideSpacePx = 12
      for (const part of [
        seededPage.getByRole('button', { name: 'Add day' }),
        seededPage.getByRole('button', { name: 'Open all days' }),
        seededPage.locator('.day-list__entry').first(),
      ]) {
        await expect(part).toBeVisible()
        const box = await part.boundingBox()
        if (!box) throw new Error('A part of the plan has no dimensions')
        expect(box.x).toBeGreaterThanOrEqual(sideSpacePx)
        expect(box.x + box.width).toBeLessThanOrEqual(
          viewport.width - sideSpacePx,
        )
      }
    })

    test('the margin of the map stays above the trip sheet', async ({
      seededPage,
    }) => {
      await seededPage.goto('/trips/japan-2026')
      const mapMargin = seededPage.locator('.map-margin')
      const tripSheet = seededPage.getByRole('region', {
        name: 'Plan and bookings',
      })
      // Give the trip its usual time to open before measuring the layout.
      await expect(mapMargin).toBeVisible()
      await expect(tripSheet).toBeVisible()
      await expect(async () => {
        const margin = await mapMargin.boundingBox()
        const sheet = await tripSheet.boundingBox()
        if (!margin || !sheet) throw new Error('A part has no dimensions')
        expect(margin.y + margin.height).toBeLessThanOrEqual(sheet.y + 1)
      }).toPass({ timeout: 5000 })
      const handle = seededPage.getByRole('slider', {
        name: 'Drag to change the height',
      })
      await expectUncovered(handle)
      await expectTapTarget(handle)
    })

    test('a tap on a day row opens the day', async ({ seededPage }) => {
      await seededPage.goto('/trips/japan-2026')
      const row = seededPage.getByRole('button', { name: /^Day 1 / })
      await expectTapTarget(row)
      await row.tap()
      const close = seededPage.getByRole('button', { name: 'Close this day' })
      await expectUncovered(close)
      await expectTapTarget(close)
    })

    test('the budget form fits the width', async ({ seededPage }) => {
      await seededPage.goto('/trips/japan-2026?sheet=budget')
      await seededPage.getByRole('button', { name: 'Set up budget' }).tap()
      const currencies = seededPage.getByRole('combobox')
      await expect(currencies.nth(1)).toBeVisible()
      for (const currency of await currencies.all()) {
        await expectInsideWidth(seededPage, currency)
        await expectUncovered(currency)
      }
    })

    test('the trip banner does not cover the open map tools', async ({
      seededPage,
    }) => {
      await seededPage.goto('/trips/japan-2026')
      await seededPage.getByRole('button', { name: 'Find a place' }).tap()
      await expectUncovered(
        seededPage.getByRole('heading', { name: 'Find a place' }),
      )
      const collapse = seededPage.getByRole('button', {
        name: 'Close',
      })
      await expectUncovered(collapse)
      await expectTapTarget(collapse)
      await collapse.tap()
      await expect(
        seededPage.getByRole('button', { name: /^Edit Japan 2026/ }),
      ).toBeVisible()
    })

    test('the calendar of a new trip shows every day in full', async ({
      emptyPage,
    }) => {
      await emptyPage.goto('/')
      await plusButton(emptyPage).tap()
      await emptyPage.getByRole('button', { name: 'Start a new trip' }).tap()
      await emptyPage
        .getByRole('button', { name: 'Open the calendar' })
        .last()
        .tap()
      const lastDay = emptyPage.getByTestId('month-grid-day').last()
      await expectUncovered(lastDay)
      const box = await lastDay.boundingBox()
      expect(box?.height).toBeGreaterThanOrEqual(TAP_TARGET)
      // Seven columns of 44px do not fit in the dialog of a 360px phone.
      expect(box?.width).toBeGreaterThanOrEqual(36)
    })

    test('a finger reaches and picks the last day of a month', async ({
      emptyPage,
      browserName,
    }) => {
      test.skip(browserName !== 'chromium', 'Only Chromium can swipe here.')
      await emptyPage.goto('/')
      await plusButton(emptyPage).tap()
      await emptyPage.getByRole('button', { name: 'Start a new trip' }).tap()
      const dialog = emptyPage.getByRole('dialog', { name: 'New trip' })
      await dialog
        .getByRole('button', { name: 'Open the calendar' })
        .last()
        .tap()
      const lastDay = dialog.getByTestId('month-grid-day').last()
      await expect(lastDay).toBeInViewport({ ratio: 1 })

      await swipe(emptyPage, viewport.height)
      await expect(dialog.getByLabel('Name')).toBeInViewport({ ratio: 1 })
      await swipe(emptyPage, -viewport.height)
      await expect(lastDay).toBeInViewport({ ratio: 1 })

      const iso = await lastDay.getAttribute('data-iso')
      const box = await lastDay.boundingBox()
      if (!iso || !box) throw new Error('The last day has no date or size')
      await emptyPage.touchscreen.tap(
        box.x + box.width / 2,
        box.y + box.height / 2,
      )
      await expect(dialog.getByTestId('date-field-input').last()).toHaveValue(
        iso,
      )
      await expect(dialog.getByTestId('month-grid')).toHaveCount(0)
      await expectUncovered(dialog.getByRole('button', { name: 'Create trip' }))
    })

    test('the offline and install notices move the page, not cover it', async ({
      emptyPage,
      context,
    }) => {
      await emptyPage.goto('/settings')
      await expect(
        emptyPage.getByRole('heading', { name: 'Settings' }),
      ).toBeVisible()
      await context.setOffline(true)
      await emptyPage.evaluate(() =>
        window.dispatchEvent(
          new Event('beforeinstallprompt', { cancelable: true }),
        ),
      )
      const offline = emptyPage
        .locator('[aria-live="polite"]')
        .filter({ hasText: 'No signal. Tabiki saves everything' })
      const install = emptyPage.locator('.install-prompt')
      await expect(offline).toBeVisible()
      await expect(install).toBeVisible()

      const content = await emptyPage
        .locator('.app-shell__content')
        .boundingBox()
      const offlineBox = await offline.boundingBox()
      const installBox = await install.boundingBox()
      if (!content || !offlineBox || !installBox)
        throw new Error('A notice has no dimensions')
      expect(offlineBox.y + offlineBox.height).toBeLessThanOrEqual(content.y)
      expect(installBox.y).toBeGreaterThanOrEqual(content.y + content.height)
      await expectUncovered(plusButton(emptyPage))
      await expectInsideWidth(
        emptyPage,
        install.getByRole('button', { name: 'Not now' }),
      )
    })

    test('the shell keeps clear of the safe areas', async ({
      emptyPage,
      browserName,
    }) => {
      test.skip(browserName !== 'chromium', 'Only Chromium can set insets.')
      const insets = { top: 47, bottom: 34 }
      const session = await emptyPage.context().newCDPSession(emptyPage)
      await session.send('Emulation.setSafeAreaInsetsOverride', { insets })
      await emptyPage.goto('/settings')
      await expect(
        emptyPage.getByRole('heading', { name: 'Settings' }),
      ).toBeVisible()
      const content = await emptyPage
        .locator('.app-shell__content')
        .boundingBox()
      const plus = await plusButton(emptyPage).boundingBox()
      if (!content || !plus) throw new Error('The shell has no dimensions')
      expect(content.y).toBeGreaterThanOrEqual(insets.top)
      expect(plus.y + plus.height).toBeLessThanOrEqual(
        viewport.height - insets.bottom,
      )
      await expectUncovered(
        emptyPage.getByRole('button', { name: 'Delete all trips' }),
      )
    })
  })
}
