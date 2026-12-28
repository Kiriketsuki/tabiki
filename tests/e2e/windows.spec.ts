/**
 * Issue 188: each window has a role and a name, holds the focus of the keyboard,
 * closes with Escape and gives the focus back.
 */
import { expect, test, type Locator, type Page } from '@playwright/test'
import { expectNoFault } from '@test/helpers/accessibility'
import { sampleDevice } from '@test/helpers/backup-device'
import { stubNetwork } from '@test/helpers/real-database'

const TRIP = '/trips/portugal-sample'
const TABS = 15

test.use({
  viewport: { width: 390, height: 664 },
  timezoneId: 'Europe/Lisbon',
  serviceWorkers: 'block',
  reducedMotion: 'reduce',
})

// WebKit needs its time for the keys and the rules of each window.
test.describe.configure({ timeout: 150_000 })

async function restore(page: Page, archive: Uint8Array): Promise<void> {
  await page.getByLabel('Choose a backup').setInputFiles({
    name: 'sample.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(archive),
  })
}

test.beforeEach(async ({ page }) => {
  await stubNetwork(page)
  await page.clock.setFixedTime(new Date('2027-05-14T12:05:00Z'))
  const { backup } = await sampleDevice()
  await page.goto('/settings')
  await expect(page.getByRole('button', { name: 'Restore' })).toBeEnabled()
  await restore(page, await backup.create())
  await expect(page.getByRole('status')).toContainText('restored 2 trips')
})

const windowIn = (page: Page) => page.getByRole('dialog', { name: /\S/ })

/** With a native window, the browser can put the focus on its own bar for a moment. */
const focusIsOutside = (dialog: Locator) =>
  dialog.evaluate((element) => {
    const active = document.activeElement
    return !(active === document.body || element.contains(active))
  })

async function expectHeldFocus(page: Page): Promise<void> {
  const dialog = windowIn(page)
  await expect(dialog.getByRole('button').first()).toBeVisible()
  await expect
    .poll(() =>
      dialog.evaluate((element) => element.contains(document.activeElement)),
    )
    .toBe(true)
  for (const key of ['Tab', 'Shift+Tab']) {
    for (let presses = 0; presses < TABS; presses++) {
      await page.keyboard.press(key)
      expect(await focusIsOutside(dialog)).toBe(false)
    }
  }
  const name = (await dialog.ariaSnapshot()).split('\n')[0]
  await expectNoFault(page, name)
}

async function expectWindow(page: Page, opener: Locator): Promise<void> {
  await opener.focus()
  await page.keyboard.press('Enter')
  await expectHeldFocus(page)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(opener).toBeFocused()
}

/** A new button that promises a window gets this check by itself. */
for (const [name, path] of [
  ['Today', `${TRIP}/today`],
  ['the plan', TRIP],
  ['the settings', '/settings'],
] as const) {
  test(`each button for a window in ${name}`, async ({ page }) => {
    await page.goto(path)
    const day = page.getByRole('button', { name: /^Day 4/ })
    if (path === TRIP) await day.press('Enter')
    const openers = page.locator('[aria-haspopup="dialog"]:visible')
    await expect(openers.first()).toBeVisible()
    // The line "Save the map" goes to the map of the day, so it is not the first now.
    if (path === TRIP)
      await expect(openers.first()).toContainText('Castle and aquarium')
    // A closed window in the page hides its buttons, and a tap can hit the wrong one.
    await expect(page.locator('dialog button')).toHaveCount(0)
    for (let index = 0; index < (await openers.count()); index++) {
      await test.step(await openers.nth(index).innerText(), () =>
        expectWindow(page, openers.nth(index)),
      )
    }
  })
}

test('the forms of a trip and the ticket of a booking', async ({ page }) => {
  await page.goto('/')
  const add = page.getByRole('button', { name: 'New trip or import' })
  await add.focus()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Start a new trip' }).press('Enter')
  await expectHeldFocus(page)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(add).toBeFocused()

  await page.goto(TRIP)
  await expectWindow(page, page.getByRole('button', { name: /^Edit Portugal/ }))

  await page.goto(`${TRIP}/bookings/sample-flight-out`)
  await expectWindow(page, page.getByRole('button', { name: /^Open ticket/ }))
})

test('Escape closes only the window on top', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New trip or import' }).press('Enter')
  await page.getByRole('button', { name: 'Start a new trip' }).press('Enter')
  const form = page.getByRole('dialog', { name: 'New trip' })
  await expect(form.getByLabel('Name')).toBeFocused()
  await page.keyboard.type('Porto')
  await page.evaluate(() =>
    window.dispatchEvent(new Event('tabiki:storage-full')),
  )
  const warning = page.getByRole('dialog', { name: 'This phone is full' })
  await expect(warning).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(warning).toHaveCount(0)
  await expect(form.getByLabel('Name')).toHaveValue('Porto')
  await expect(form.getByLabel('Name')).toBeFocused()

  // Nobody saved "Porto" yet, so the next Escape asks first.
  await page.keyboard.press('Escape')
  const question = form.getByRole('group', { name: 'Leave without saving?' })
  await question.getByRole('button', { name: 'Leave', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('the search and the saved map', async ({ page }) => {
  await page.goto(TRIP)
  const tools = page.getByRole('button', { name: 'Find a place' })
  await tools.press('Enter')
  const search = page.getByRole('region', { name: 'Find a place' })
  await expect(search).toBeFocused()
  const close = search.getByRole('button', { name: 'Close', exact: true })
  const save = search.getByRole('button', { name: 'Save map', exact: true })
  await page.keyboard.press('Shift+Tab')
  await expect(save).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(close).toBeFocused()
  const field = search.getByTestId('map-layer-control-search')
  await expect(field).toBeEnabled()
  await page.keyboard.press('Tab')
  await expect(field).toBeFocused()
  await page.evaluate(() =>
    window.dispatchEvent(new Event('tabiki:storage-full')),
  )
  const warning = page.getByRole('dialog', { name: 'This phone is full' })
  await expect(warning).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(warning).toHaveCount(0)
  await expect(field).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(search).toHaveCount(0)
  await expect(tools).toBeFocused()

  await page.keyboard.press('Enter')
  await search.getByRole('button', { name: 'Save map' }).press('Enter')
  await expectHeldFocus(page)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(tools).toBeFocused()
})

test('the question of a restore and the warning of a full phone', async ({
  page,
}) => {
  const { backup, sql } = await sampleDevice()
  sql.exec("UPDATE bookings SET notes='Check in' WHERE id='sample-flight-out'")
  await restore(page, await backup.create())
  for (const position of ['1 of 2', '2 of 2']) {
    await expect(windowIn(page)).toContainText(position)
    await expectHeldFocus(page)
    await expect(
      page.getByRole('button', { name: 'Keep my trip' }),
    ).toBeEnabled()
    await page.keyboard.press('Escape')
  }
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await page.evaluate(() =>
    window.dispatchEvent(new Event('tabiki:storage-full')),
  )
  await expectHeldFocus(page)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
