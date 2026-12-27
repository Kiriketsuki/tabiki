/**
 * Issue 140: a coordinate keeps its minus sign.
 */
import { test, expect } from '@playwright/test'

test.use({
  viewport: { width: 390, height: 664 },
  hasTouch: true,
  serviceWorkers: 'block',
})

test('a longitude keeps its sign when a person types it', async ({ page }) => {
  await page.goto('/import')
  await page.getByRole('button', { name: 'New', exact: true }).tap()
  await page.getByRole('button', { name: 'Add destination' }).tap()
  await page.getByPlaceholder('Name *').fill('London')
  await page.getByRole('button', { name: 'Add', exact: true }).tap()

  for (const [placeholder, text] of [
    ['Latitude', '0.5'],
    ['Longitude', '-0.12'],
  ]) {
    const field = page.getByPlaceholder(placeholder)
    await field.tap()
    await field.pressSequentially(text)
    await field.blur()
    await expect(field).toHaveValue(text)
  }
})
