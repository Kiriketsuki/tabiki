/**
 * Issue 210: Firefox asks the person if Tabiki may keep its data. The question
 * comes after the first saved trip. This test stands in for that browser.
 */
import { expect, test, type Page } from '@playwright/test'
import { importSample, stubNetwork } from '@test/helpers/real-database'

const FIREFOX =
  'Mozilla/5.0 (Android 16; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0'

test.use({
  viewport: { width: 390, height: 664 },
  hasTouch: true,
  userAgent: FIREFOX,
})

const questions = (page: Page) =>
  page.evaluate(() => Number(localStorage.getItem('test-questions') ?? 0))

test('asks after the first saved trip, and again only in Settings', async ({
  page,
}) => {
  await stubNetwork(page)
  await page.addInitScript(() => {
    StorageManager.prototype.persisted = () =>
      Promise.resolve(localStorage.getItem('test-answer') === 'yes')
    StorageManager.prototype.persist = () => {
      const count = Number(localStorage.getItem('test-questions') ?? 0) + 1
      localStorage.setItem('test-questions', String(count))
      if (count > 1) localStorage.setItem('test-answer', 'yes')
      return Promise.resolve(count > 1)
    }
  })

  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Your trips' })).toBeVisible()
  expect(await questions(page)).toBe(0)

  await importSample(page)
  await expect.poll(() => questions(page)).toBe(1)

  // The person said no. A new start and a new save do not ask again.
  await page.goto('/import')
  await expect(page.getByText('Choose a file')).toBeVisible()
  expect(await questions(page)).toBe(1)

  await page.goto('/settings')
  const keep = page.getByRole('button', {
    name: 'Keep my trips on this device',
  })
  await keep.tap()
  await expect(keep).toHaveCount(0)
  expect(await questions(page)).toBe(2)
})
