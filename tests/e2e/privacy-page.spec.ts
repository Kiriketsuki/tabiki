/** Issue 466: a person reads what Tabiki knows, also without the app and a script. */
import { expect, test } from './fixtures'

test('the settings lead to the page and the page leads back', async ({
  emptyPage: page,
}) => {
  await page.goto('/settings')
  await page.getByRole('link', { name: 'What Tabiki knows about you' }).click()
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'What Tabiki knows about you',
    }),
  ).toBeVisible()
  await page.getByRole('link', { name: 'Back to Tabiki' }).click()
  await expect(page.getByRole('navigation')).toBeVisible()
})

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 320, height: 568 } })

  test('the page opens and fits a narrow phone', async ({ page }) => {
    const others: string[] = []
    page.on('request', (request) => {
      if (new URL(request.url()).hostname !== '127.0.0.1')
        others.push(request.url())
    })
    await page.goto('/privacy.html')
    const heading = page.getByRole('heading', {
      name: 'The servers that Tabiki',
    })
    await expect(heading).toBeVisible()
    const box = await page.locator('main').boundingBox()
    expect(box?.width).toBeLessThanOrEqual(320)
    expect(others).toEqual([])
  })
})
