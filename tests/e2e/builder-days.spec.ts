import { expect, test } from '@playwright/test'
import { isMobile } from '@test/helpers/is-mobile'

test('the trip builder keeps each city on its day in Check', async ({
  page,
}) => {
  // A render loop after Add day can leave the page unable to answer.
  test.setTimeout(12_000)
  await page.goto('/import')
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByLabel('Name of the trip').fill('Portugal Sample')
  await page.getByRole('tab', { name: 'Days' }).click()

  for (const city of ['Lisbon', 'Porto']) {
    await page.getByRole('button', { name: 'Add day' }).click({ timeout: 4000 })
    const field = page.getByLabel('Cities').last()
    await field.fill(city, { timeout: 4000 })
    await field.press('Enter')
  }

  await page.getByRole('tab', { name: 'Check' }).click()
  await expect(
    page.getByRole('heading', { name: 'Portugal Sample' }),
  ).toBeVisible()
  const days = page.locator('.review-day')
  await expect(days).toHaveCount(2)
  await expect(days).toContainText(['Lisbon', 'Porto'])
})

test.describe('city entry on a phone', () => {
  test.use({
    viewport: { width: 390, height: 664 },
    hasTouch: true,
    isMobile,
  })

  test.beforeEach(async ({ page }) => {
    await page.goto('/import')
    await page.getByRole('button', { name: 'New', exact: true }).tap()
    await page.getByLabel('Name of the trip').fill('Portugal Sample')
    await page.getByRole('tab', { name: 'Days' }).tap()
    await page.getByRole('button', { name: 'Add day' }).tap()
    await page.getByLabel('Cities').tap()
    await page.getByLabel('Cities').fill('Lisbon')
  })

  test('tapping Check keeps a city without Enter', async ({ page }) => {
    await page.getByRole('tab', { name: 'Check' }).tap()
    await expect(page.locator('.review-day .city-chip')).toHaveText(['Lisbon'])
  })

  test('changing steps without moving focus keeps the city', async ({
    page,
  }) => {
    await expect(page.getByLabel('Cities')).toBeFocused()
    await page.getByRole('tab', { name: 'Check' }).dispatchEvent('click')
    await expect(page.locator('.review-day .city-chip')).toHaveText(['Lisbon'])
  })

  test('leaving the field and pressing Enter add each city once', async ({
    page,
  }) => {
    const input = page.getByLabel('Cities')
    await page.getByLabel('Title').tap()
    await expect(
      page.getByRole('button', { name: 'Remove Lisbon' }),
    ).toBeVisible()
    await expect(input).toHaveValue('')
    await input.fill(' Lisbon ')
    await input.press('Enter')
    await input.fill('Porto')
    await input.press('Enter')
    await page.getByRole('tab', { name: 'Check' }).tap()
    await expect(page.locator('.review-day .city-chip')).toHaveText([
      'Lisbon',
      'Porto',
    ])
  })
})
