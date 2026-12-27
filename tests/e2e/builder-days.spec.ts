import { expect, test } from '@playwright/test'

test('the trip builder keeps each city on its day in Review', async ({
  page,
}) => {
  // A render loop after Add Day can leave the page unable to answer.
  test.setTimeout(12_000)
  await page.goto('/import')
  await page.getByRole('button', { name: 'Builder' }).click()
  await page.getByLabel('Trip Name').fill('Portugal Sample')
  await page.getByRole('tab', { name: 'Days' }).click()

  for (const city of ['Lisbon', 'Porto']) {
    await page.getByRole('button', { name: 'Add Day' }).click({ timeout: 4000 })
    const field = page.getByLabel('Cities').last()
    await field.fill(city, { timeout: 4000 })
    await field.press('Enter')
  }

  await page.getByRole('tab', { name: 'Review' }).click()
  await expect(
    page.getByRole('heading', { name: 'Portugal Sample' }),
  ).toBeVisible()
  const days = page.locator('.review-day')
  await expect(days).toHaveCount(2)
  await expect(days).toContainText(['Lisbon', 'Porto'])
})
