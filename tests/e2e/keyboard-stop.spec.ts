/**
 * Issue 188: a person opens and closes a stop with the keyboard only.
 */
import { test, expect, type Locator, type Page } from '@playwright/test'
import { expectNoFault } from '@test/helpers/accessibility'
import { booking, fillPhone, flight, trip } from '@test/helpers/filled-trip'
import { twoCodes } from '@test/helpers/import-values'
import {
  importSample,
  previewSample,
  stubNetwork,
  zipSample,
} from '@test/helpers/real-database'

test.use({ viewport: { width: 390, height: 664 }, serviceWorkers: 'block' })

/** Each control on the way draws its own line, or the browser has the focus. */
const showsFocus = (page: Page) =>
  page.evaluate(() => {
    const active = document.activeElement
    if (!active || active === document.body) return true
    const { outlineStyle, outlineWidth } = getComputedStyle(active)
    return outlineStyle !== 'none' && parseFloat(outlineWidth) >= 2
  })

/** Tabs until the control has the focus, as a person without a mouse does. */
async function tabTo(
  page: Page,
  control: Locator,
  key: 'Tab' | 'Shift+Tab' = 'Tab',
): Promise<void> {
  await control.waitFor()
  for (let presses = 0; presses < 60; presses++) {
    if (await control.evaluate((el) => el === document.activeElement)) return
    expect(await showsFocus(page)).toBe(true)
    await page.keyboard.press(key)
  }
  throw new Error('Tab never reached the control')
}

const holdsFocus = (dialog: Locator) =>
  dialog.evaluate((el) => el.contains(document.activeElement))

test('Choose stops puts the keyboard on the first stop in the list', async ({
  page,
}) => {
  await fillPhone(page)
  await page.goto(booking(flight))
  await page.getByRole('button', { name: 'Edit', exact: true }).press('Enter')
  const choose = page.getByRole('button', { name: 'Choose stops' })
  await choose.press('Enter')
  const stops = page.getByRole('checkbox', { name: /^Add/ })
  await expect(stops).toHaveCount(40)
  await expect(stops.first()).toBeFocused()
  await expect(stops.first()).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('Tab')
  await expect(stops.nth(1)).toBeFocused()
})

test('the answers below a booking leave the field with focus in sight', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await fillPhone(page)
  await page.goto(booking(flight))
  await page.getByRole('button', { name: 'Edit', exact: true }).press('Enter')
  const more = page.getByText('More', { exact: true })
  await more.focus()
  const notes = page.getByLabel('Notes', { exact: true })
  if (!(await notes.isVisible())) await page.keyboard.press('Enter')
  await expect(notes).toBeVisible()
  await reachNotes(page, notes)
})

test('a question in the stop window leaves Notes above its answers', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await fillPhone(page)
  await page.goto(trip)
  await page.locator('.open-day__stops button').first().press('Enter')
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Edit', exact: true }).press('Enter')
  await dialog.getByLabel('Name', { exact: true }).fill('Lisbon')
  await page.keyboard.press('Escape')
  await expect(
    dialog.getByRole('button', { name: 'Keep writing' }),
  ).toBeFocused()
  const notes = dialog.getByRole('textbox', { name: 'Notes', exact: true })
  if (!(await notes.isVisible()))
    await dialog.getByText('More', { exact: true }).press('Enter')
  await reachNotes(page, notes)
})

async function reachNotes(page: Page, notes: Locator): Promise<void> {
  await tabTo(page, notes)
  await expectInSight(notes)
}

async function expectInSight(
  control: Locator,
  part: 'middle' | 'all' = 'middle',
): Promise<void> {
  await expect
    .poll(() =>
      control.evaluate((field, area) => {
        const box = field.getBoundingClientRect()
        const hit = (y: number) =>
          field.contains(document.elementFromPoint(box.x + box.width / 2, y))
        return area === 'all'
          ? hit(box.top + 1) && hit(box.bottom - 1)
          : hit(box.y + box.height / 2)
      }, part),
    )
    .toBe(true)
}

for (const [width, height, size] of [
  [390, 844, 100],
  [320, 568, 312],
] as const) {
  test(`the button for all days stays in sight during the trip at ${size}%`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width, height })
    await fillPhone(page)
    await page.clock.setFixedTime(new Date('2027-05-13T12:30:00Z'))
    await page.goto(trip)
    await page.evaluate((percent) => {
      document.documentElement.style.fontSize = percent + '%'
    }, size)
    await expect(page.locator('.open-day')).toHaveCount(1)

    const open = page.getByRole('button', { name: 'Open all days' })
    const close = page.getByRole('button', { name: 'Close all days' })
    await page.getByTestId('add-day').focus()
    await page.keyboard.press('Tab')
    await expect(open).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.locator('.open-day')).toHaveCount(7)
    await expect(close).toBeFocused()
    await expectInSight(close)
    await page.keyboard.press('Space')
    await expect(page.locator('.open-day')).toHaveCount(0)
    await expect(open).toBeFocused()
    await expectInSight(open)
  })
}

test('the safe answer stays in view when the letters grow in Settings', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await fillPhone(page)
  const remove = page.getByRole('button', {
    name: 'Delete all trips',
    exact: true,
  })
  await remove.press('Enter')
  const keep = page.getByRole('button', { name: 'Keep my trips', exact: true })
  await expect(keep).toBeFocused()
  await page.setViewportSize({ width: 320, height: 568 })
  for (const size of [200, 312]) {
    await page.evaluate((percent) => {
      document.documentElement.style.fontSize = percent + '%'
    }, size)
    await expect(keep).toBeFocused()
    await expectInSight(keep)
  }
  await page.setViewportSize({ width: 568, height: 320 })
  await expectInSight(keep)
  await page.keyboard.press('Escape')
  await expect(remove).toBeFocused()
  await expectInSight(remove)
  // WebKit can also lose the answer when the text starts at the largest size.
  await page.setViewportSize({ width: 320, height: 568 })
  await page.keyboard.press('Enter')
  await expect(keep).toBeFocused()
  await expectInSight(keep)
  await page.keyboard.press('Escape')
  await expect(remove).toBeFocused()
})

test('Enter and Space open the trip, a day and a booking', async ({ page }) => {
  await stubNetwork(page)
  await page.clock.setFixedTime(new Date('2027-05-01T08:00:00Z'))
  await importSample(page)
  const heading = page.getByRole('heading', {
    name: 'Portugal Sample',
    level: 1,
  })
  await expect(heading).toBeVisible()
  const edit = page.getByRole('button', { name: 'Edit Portugal Sample' })
  for (const key of ['Enter', 'Space']) {
    await edit.press(key)
    await expect(page.getByRole('dialog', { name: 'Edit trip' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(edit).toBeFocused()
    await page.getByRole('button', { name: 'Whole trip' }).press('Enter')
    await page.locator('[data-overview-day]').first().press(key)
    await expect(page.getByRole('button', { name: 'By day' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  }
  await page.getByRole('tab', { name: 'Bookings' }).press('Enter')
  await page.locator('.bookings-tab__row').first().press('Space')
  await expect(page).toHaveURL(/\/bookings\//)
})

test('By hour and Whole trip give both times of a stop', async ({ page }) => {
  await stubNetwork(page)
  await page.clock.setFixedTime(new Date('2027-05-11T08:00:00Z'))
  await importSample(page)
  await page.getByRole('button', { name: 'By hour' }).press('Enter')
  const visit = page.getByRole('button', { name: /Jerónimos Monastery/ })
  await expect(visit).toHaveAccessibleName(/Jerónimos Monastery 09:30 to 11:00/)
  await page.getByRole('button', { name: 'Whole trip' }).press('Enter')
  const day = page.locator('[data-overview-day]').nth(1)
  await expect(day).toHaveAccessibleName(
    /Belém by the river Tue 11 May 6 stops/,
  )
  await expect(day).toHaveAccessibleDescription(/09:30 to 11:00/)
  // The focus line must go around the chart as well as the day.
  await expect(day.locator('.day-hours')).toBeVisible()
})

test('the selected tab keeps its line in forced colours', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium')
  await page.emulateMedia({ forcedColors: 'active' })
  await stubNetwork(page)
  await importSample(page)
  const selected = page.getByRole('tab', { selected: true })
  await expect(selected).toHaveCSS('text-decoration-line', 'underline')
  await expect(page.getByRole('tab', { selected: false }).first()).toHaveCSS(
    'text-decoration-line',
    'none',
  )
})

test('more contrast gives the quiet words full ink and a thicker focus line', async ({
  page,
  browserName,
}) => {
  await stubNetwork(page)
  // Chrome 110 ignores a colour mix. Make that function unknown in one browser.
  if (browserName === 'chromium')
    await page.route('**/*.css', async (route) => {
      const response = await route.fetch()
      const body = (await response.text()).replaceAll(
        'color-mix(',
        'unknown-colour(',
      )
      await route.fulfill({ response, body })
    })
  await page.goto('/settings')
  const choices = page.getByRole('group', { name: 'Colours' })
  const letters = page.getByRole('switch', { name: 'Plain letters for names' })
  const other = choices.getByRole('button', { pressed: false }).first()
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({
      colorScheme,
      contrast: 'more',
      reducedMotion: 'reduce',
    })
    await expect(page.locator('html')).toHaveAttribute(
      'data-theme',
      colorScheme,
    )
    await page.keyboard.press('Tab')
    await other.focus()
    await expect(other).toHaveCSS('outline-width', '3px')
    const ink = await choices
      .getByRole('button', { pressed: true })
      .evaluate((el) => getComputedStyle(el).color)
    await expect(other).toHaveCSS('color', ink)
    await expect(letters).not.toBeChecked()
    await expect(letters).toHaveCSS('border-top-style', 'solid')
    await expect(letters).toHaveCSS('border-top-width', '1px')
    await expect(letters).toHaveCSS('border-top-color', ink)
  }
})

test('the arrow keys move between the parts of a trip', async ({ page }) => {
  await stubNetwork(page)
  await importSample(page)
  const tab = (name: string) => page.getByRole('tab', { name, exact: true })
  await tabTo(page, tab('plan'))
  for (const [key, name] of [
    ['ArrowRight', 'bookings'],
    ['End', 'budget'],
    ['ArrowRight', 'plan'],
    ['ArrowLeft', 'budget'],
    ['Home', 'plan'],
  ]) {
    await page.keyboard.press(key)
    await expect(tab(name)).toBeFocused()
    await expect(tab(name)).toHaveAttribute('aria-selected', 'true')
    const panel = page.getByRole('tabpanel', { name, exact: true })
    await expect(panel).toBeVisible()
    await expect(tab(name)).toHaveAttribute(
      'aria-controls',
      (await panel.getAttribute('id'))!,
    )
    expect(await showsFocus(page)).toBe(true)
  }
  await page.keyboard.press('End')
  await expect(tab('budget')).toBeFocused()
  await tabTo(page, page.getByRole('button', { name: 'Set up budget' }))
  await page.keyboard.press('Enter')
  const total = page.getByLabel('Budget', { exact: true })
  await tabTo(page, total)
  await page.keyboard.type('500')
  await tabTo(page, tab('budget'), 'Shift+Tab')
  await page.keyboard.press('Home')
  await expect(
    page.getByRole('group', { name: 'Leave without saving?' }),
  ).toBeVisible()
  await expect(tab('budget')).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('button', { name: 'Keep writing' }).press('Enter')
  await expect(tab('budget')).toBeFocused()
  await expect(total).toHaveValue('500')
})

test('a stop opens, keeps the focus and closes with the keyboard', async ({
  page,
}) => {
  await stubNetwork(page)
  await importSample(page)
  await tabTo(page, page.getByRole('button', { name: 'Open all days' }))
  await page.keyboard.press('Enter')
  const row = page.getByRole('button', { name: /Arrive in Lisbon on EX101/ })
  await tabTo(page, row)
  await page.keyboard.press('Enter')

  const dialog = page.getByRole('dialog', {
    name: 'Arrive in Lisbon on EX101',
  })
  await expect(dialog).toBeVisible()
  for (let presses = 0; presses < 12; presses++) {
    await page.keyboard.press('Tab')
    expect(await holdsFocus(dialog)).toBe(true)
  }

  await tabTo(page, dialog.getByRole('button', { name: 'Edit', exact: true }))
  await page.keyboard.press('Enter')
  const editor = page.getByRole('dialog', { name: 'Edit stop' })
  await expect(editor).toBeVisible()
  await expect(editor.getByLabel('Name', { exact: true })).toBeFocused()
  await expect(
    editor.getByRole('button', { name: 'Edit', exact: true }),
  ).toHaveCount(0)
  await expectNoFault(page, 'stop editor')

  // Escape leaves the editor, and then the window.
  await page.keyboard.press('Escape')
  await expect(dialog).toBeVisible()
  // The editor fades out, and it has a "Cancel" too.
  await expect(dialog.getByLabel('Day', { exact: true })).toHaveCount(0)
  await tabTo(page, dialog.getByRole('button', { name: 'Delete' }))
  await page.keyboard.press('Enter')
  const keep = dialog.getByRole('button', { name: 'Keep stop' })
  await expect(keep).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog.getByRole('button', { name: 'Delete' })).toBeFocused()
  // Escape gives the safe answer too, and the window stays.
  await page.keyboard.press('Enter')
  await expect(keep).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(keep).toHaveCount(0)
  await expect(dialog.getByRole('button', { name: 'Delete' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(row).toBeFocused()
})

test('the import warning stays in sight as the text grows and the phone turns', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 320, height: 568 })
  await stubNetwork(page)
  await previewSample(page, twoCodes)
  const warning = page.getByRole('button', { name: '1 thing to check' })
  await expect(
    page.getByRole('button', { name: 'Import', exact: true }),
  ).toBeEnabled()
  await warning.press('Enter')
  await expect(
    page.getByRole('listitem').filter({ hasText: 'line 28' }),
  ).toContainText('Tabiki will skip the price of a booking on line 28.')
  for (const size of [200, 312]) {
    await page.evaluate((percent) => {
      document.documentElement.style.fontSize = percent + '%'
    }, size)
    await expect(warning).toBeFocused()
    await expectInSight(warning, 'all')
  }
  await page.setViewportSize({ width: 568, height: 320 })
  await expect(warning).toBeFocused()
  await expectInSight(warning)
  await page.keyboard.press('Tab')
  const firstDay = page.getByRole('button', { name: /Open Day 1\b/ })
  await expect(firstDay).toBeFocused()
  await expectInSight(firstDay)
})

test('a trip file goes in and a stop changes with the keyboard', async ({
  page,
}) => {
  await stubNetwork(page)
  await page.goto('/import')
  const chooser = page.waitForEvent('filechooser')
  await tabTo(page, page.getByRole('button', { name: /choose|browse|zip/i }))
  await page.keyboard.press('Enter')
  await (
    await chooser
  ).setFiles({
    name: 'portugal-sample.zip',
    mimeType: 'application/zip',
    buffer: zipSample((_name, text) => text),
  })
  const start = page.getByRole('button', { name: 'Import', exact: true })
  await tabTo(page, start)
  await page.keyboard.press('Enter')
  await page.waitForURL(/\/trips\/portugal/)

  await tabTo(page, page.getByRole('button', { name: 'Open all days' }))
  await page.keyboard.press('Enter')
  const row = page.getByRole('button', { name: /Arrive in Lisbon on EX101/ })
  await tabTo(page, row)
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog')
  await tabTo(page, dialog.getByRole('button', { name: 'Edit', exact: true }))
  await page.keyboard.press('Enter')
  const name = page.getByLabel('Name', { exact: true })
  await tabTo(page, name)
  await page.keyboard.press('End')
  await page.keyboard.type(' early')
  await tabTo(page, page.getByRole('button', { name: 'Save', exact: true }))
  await page.keyboard.press('Enter')

  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: /Arrive in Lisbon on EX101 early/ }),
  ).toBeVisible()
})

test('a person can read the whole report with keys before saving it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await stubNetwork(page)
  await page.goto('/settings')
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
  })
  const open = page.getByRole('button', { name: 'Make a report' })
  await expect(open).toBeEnabled()
  expect.soft(await open.getAttribute('aria-haspopup')).toBe('dialog')
  await open.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Make a report' })
  const file = dialog.getByRole('region', { name: 'Report file' })
  await expect(file).toBeVisible()
  await dialog.getByLabel('What happened?').press('Tab')
  await expect(file).toBeFocused()
  expect(await showsFocus(page)).toBe(true)
  const canRead = (line: 'first' | 'last') =>
    file.evaluate((el, line) => {
      const box = el.getBoundingClientRect()
      const y = line === 'first' ? box.top + 1 : box.bottom - 1
      return el.contains(document.elementFromPoint(box.x + box.width / 2, y))
    }, line)
  await expect.poll(() => canRead('first')).toBe(true)
  await page.keyboard.press('End')
  await expect.poll(() => canRead('last')).toBe(true)
  await page.keyboard.press('Escape')
  await expect(open).toBeFocused()
})
