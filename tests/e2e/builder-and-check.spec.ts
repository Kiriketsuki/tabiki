/**
 * Issues 140 and 141: a longitude keeps its minus sign, and the check step
 * shows what stops the import.
 */
import { test, expect } from '@playwright/test'
import { stubNetwork, zipSample } from '@test/helpers/real-database'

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

test('the check step shows why the import cannot start', async ({ page }) => {
  await stubNetwork(page)
  await page.goto('/import')
  await page.getByRole('button', { name: /^upload$/i }).tap()
  await page.locator('input[type=file]').setInputFiles({
    name: 'portugal-sample.zip',
    mimeType: 'application/zip',
    buffer: zipSample((name, text) =>
      name.endsWith('day-2.trkip')
        ? text.replace(/^trip: .*$/m, 'trip: other-trip')
        : text,
    ),
  })
  await page
    .getByRole('button', { name: /^next/i, disabled: false })
    .last()
    .tap()

  await expect(page.getByText(/belongs to another trip/)).toBeVisible()
  await expect(page.getByText('Everything is fine')).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: /^import/i }).last(),
  ).toBeDisabled()
})
