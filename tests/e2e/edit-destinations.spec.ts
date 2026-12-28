import { expect, test } from '@playwright/test'
import { importSample, stubNetwork } from '@test/helpers/real-database'
import { isMobile } from '@test/helpers/is-mobile'

test.use({
  viewport: { width: 320, height: 664 },
  hasTouch: true,
  isMobile,
  serviceWorkers: 'block',
})

test('Edit trip renames and adds a destination, and a stop can use it', async ({
  page,
}) => {
  await stubNetwork(page)
  await importSample(page)
  await page.goto('/trips/portugal-sample')
  const open = () =>
    page.getByRole('button', { name: 'Edit Portugal Sample' }).tap()
  await open()
  const list = page.getByRole('region', { name: 'Destinations' })
  const row = (name: string) => list.locator('.paper-row', { hasText: name })
  await row('Lisbon').tap()
  await list.getByLabel('Name').fill('Lisboa')
  await list.getByRole('button', { name: 'Add a destination' }).tap()
  await expect(list.getByLabel('Name')).toBeFocused()
  await list.getByLabel('Name').fill('London')
  await list.getByLabel('Place on the map').fill('London')

  const save = page.getByRole('button', { name: 'Save', exact: true })
  await save.tap()
  await expect(list.getByRole('alert')).toHaveText(
    'Type two numbers, for example 38.71, -9.14.',
  )
  await list.getByLabel('Place on the map').fill('51.51, -0.13')
  await list.getByLabel('Country').fill('United Kingdom')
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 664 })
    const country = row('London').getByText('United Kingdom')
    expect((await country.boundingBox())!.height).toBeLessThan(32)
    for (const control of await list.locator('button, input').all()) {
      const box = (await control.boundingBox())!
      expect(box.height).toBeGreaterThanOrEqual(48)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
    }
  }
  await save.tap()
  await expect(list).toHaveCount(0)

  await page.reload()
  await open()
  await expect(list.locator('.paper-row bdi')).toHaveText([
    'Lisboa',
    /./,
    'London',
  ])
  await page.getByRole('button', { name: 'Cancel' }).tap()

  await page.getByRole('button', { name: /^Day 1/ }).tap()
  await page.locator('[data-item-id]').first().tap()
  await page.getByRole('button', { name: 'Edit', exact: true }).tap()
  await page.getByLabel('Take the place from').selectOption('London')
  await expect(page.getByLabel('Place', { exact: true })).toHaveValue('London')
})

test('Edit trip changes the currency, and a new price gets it', async ({
  page,
}) => {
  await stubNetwork(page)
  await importSample(page)
  await page.goto('/trips/portugal-sample?sheet=bookings')
  const total = page.locator('.bookings-tab')
  await expect(total).toContainText('€')
  const before = await total.innerText()

  await page.getByRole('button', { name: 'Edit Portugal Sample' }).tap()
  const currency = page.getByLabel('Currency')
  await expect(currency).toHaveValue('SGD')
  // The window grows when it opens, so the first size can be too small.
  await expect
    .poll(async () => (await currency.boundingBox())?.height)
    .toBeGreaterThanOrEqual(48)
  const box = (await currency.boundingBox())!
  expect(box.x + box.width).toBeLessThanOrEqual(320)
  await currency.selectOption('JPY')
  await page.getByRole('button', { name: 'Save', exact: true }).tap()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await total.innerText()).toBe(before)

  await page.reload()
  await page.getByRole('button', { name: 'Edit Portugal Sample' }).tap()
  await expect(currency).toHaveValue('JPY')
  await page.getByRole('button', { name: 'Cancel' }).tap()

  await page.goto('/trips/portugal-sample/bookings/new')
  await expect(page.getByLabel('Currency')).toHaveValue('JPY')
})
