/**
 * Issue 518: a new person looks at a made-up trip, and it never counts as an own one.
 * These tests use the real database, because its triggers say what a person changed.
 */
import { readFileSync } from 'node:fs'
import { strFromU8, unzipSync } from 'fflate'
import { expect, test } from './fixtures'
import { stubNetwork } from '@test/helpers/real-database'

test.use({ viewport: { width: 390, height: 664 }, serviceWorkers: 'block' })

test('a new person opens the example, changes it and removes it with one tap', async ({
  page,
}) => {
  await stubNetwork(page)
  await page.goto('/')
  await expect(
    page.getByText('Plan a trip and see each day on your phone'),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Look at a made-up trip' }).click()

  await expect(
    page.getByRole('heading', { name: 'Portugal by train' }),
  ).toBeVisible()
  await expect(page.getByText('Made-up trip')).toBeVisible()
  await expect(page.getByText('Arrive in Lisbon').first()).toBeVisible()
  await expect(page.getByRole('link', { name: /Share with/ })).toHaveCount(0)

  // The list still offers the first own trip, and the example is not the next one.
  await page.getByRole('link', { name: 'Trips' }).click()
  const row = page.getByRole('button', { name: /Portugal by train/ }).last()
  await expect(row).toContainText('Made-up trip')
  await expect(row).not.toContainText('Next')
  await expect(
    page.getByRole('button', { name: 'New trip' }).first(),
  ).toBeVisible()

  await row.click()
  await page.getByRole('button', { name: 'Remove the example' }).click()
  await expect(page.getByText('No trips yet.')).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Look at a made-up trip' }),
  ).toBeVisible()
})

test('a changed example asks before it goes away', async ({ page }) => {
  await stubNetwork(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'Look at a made-up trip' }).click()
  await page.getByRole('button', { name: /^Day 1 / }).click()
  await page.getByRole('button', { name: 'Add stop' }).first().click()
  await page.getByPlaceholder('Name of the stop').fill('My own stop')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  // The line about stops that are not on the map names it, too.
  const own = page.locator('[data-item-id]', { hasText: 'My own stop' })
  await expect(own).toBeVisible()

  const remove = page.getByRole('button', { name: 'Remove the example' })
  await remove.click()
  const question = page.getByRole('group', {
    name: 'Remove the example with your changes?',
  })
  await question.getByRole('button', { name: 'Keep trip' }).click()
  await expect(own).toBeVisible()

  await remove.click()
  await question.getByRole('button', { name: 'Remove trip' }).click()
  await expect(page.getByText('No trips yet.')).toBeVisible()
})

test('a backup holds the own trip and not the example', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'canShare', { value: () => false }),
  )
  await stubNetwork(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'Look at a made-up trip' }).click()
  await expect(page.getByText('Made-up trip')).toBeVisible()
  await page.goto('/')
  await page.getByRole('button', { name: 'New trip', exact: true }).click()
  await page.getByLabel('Name').fill('Kyoto in winter')
  await page.getByRole('button', { name: 'Create trip' }).click()
  await expect(page.getByRole('heading', { name: 'Kyoto' })).toBeVisible()

  await page.goto('/settings')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Back up everything' }).click()
  const files = unzipSync(readFileSync(await (await download).path()))
  const trips = Object.keys(files).filter((name) =>
    name.endsWith('/trip.trkip'),
  )
  expect(trips).toHaveLength(1)
  expect(strFromU8(files[trips[0]])).toContain('Kyoto in winter')
})
