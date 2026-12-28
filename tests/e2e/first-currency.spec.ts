import { expect } from '@playwright/test'
import { readSeededTables } from '@test/helpers/seeded-db'
import { test } from './fixtures'

// Issue 462: a new phone in Singapore made its first trip in USD.
test.use({
  locale: 'en-SG',
  viewport: { width: 390, height: 664 },
  hasTouch: true,
})

test('a new phone starts in its own currency, and a choice wins', async ({
  emptyPage: page,
}) => {
  await page.goto('/settings')
  const currency = page.getByLabel('Your currency')
  await expect(currency).toHaveValue('SGD')

  await page.goto('/')
  await page.getByRole('button', { name: 'New trip', exact: true }).tap()
  const form = page.getByRole('dialog', { name: 'New trip' })
  await form.getByLabel('Name').fill('First trip')
  for (const field of await form.getByTestId('date-field-input').all()) {
    await field.fill('2027-05-10')
    await field.press('Enter')
  }
  await form.getByRole('button', { name: 'Create trip' }).tap()
  await expect(page.getByRole('heading', { name: 'First trip' })).toBeVisible()
  const { trips } = await readSeededTables(page)
  expect(trips.map((trip) => trip['home_currency'])).toEqual(['SGD'])

  await page.goto('/settings')
  await currency.selectOption('JPY')
  await page.reload()
  await expect(currency).toHaveValue('JPY')
})
