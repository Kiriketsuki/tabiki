import { expect, test } from '@playwright/test'
import { stubNetwork } from '@test/helpers/real-database'

test('the delete warning and the button fit together on a small phone', async ({
  page,
  browserName,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await stubNetwork(page)
  await page.addInitScript(() => {
    localStorage.setItem('tabiki:told-works-without-signal', '1')
  })
  await page.goto('/settings')
  const button = page.getByRole('button', { name: 'Delete all trips' })
  const section = page.locator('section').filter({ has: button })
  await expect(button).toBeEnabled()
  await page.evaluate(() => document.fonts.ready)
  await section.scrollIntoViewIfNeeded()
  await expect(section).toBeInViewport({ ratio: 1 })
  await page.screenshot({ path: `pictures/delete-320-${browserName}.png` })
  await expect(section.getByRole('heading')).toHaveText('Delete all trips')
  await expect(section).toContainText('asks you again if one stays open')
})
