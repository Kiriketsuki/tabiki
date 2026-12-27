/**
 * Issue 52: every page starts with the chosen theme, not only Settings.
 */
import { test, expect } from './fixtures'

const html = 'html'

test.describe('Theme at start', () => {
  test('a reload of the trips page keeps the dark theme', async ({
    emptyPage,
  }) => {
    await emptyPage.goto('/')
    // Firefox drops a reload while the app still starts.
    await expect(
      emptyPage.getByRole('region', { name: 'Your trips' }),
    ).toBeVisible()
    await emptyPage.evaluate(() => localStorage.setItem('trkip:theme', 'dark'))
    await emptyPage.reload()
    await expect(emptyPage.locator(html)).toHaveAttribute('data-theme', 'dark')
  })

  test('the choice System follows a dark phone on the trips page', async ({
    emptyPage,
  }) => {
    await emptyPage.emulateMedia({ colorScheme: 'dark' })
    await emptyPage.goto('/')
    await expect(emptyPage.locator(html)).toHaveAttribute('data-theme', 'dark')
  })
})
