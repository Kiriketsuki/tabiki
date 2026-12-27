/** Issue 210: Firefox and Safari give an app no install button. */
import { expect, test } from '@playwright/test'
import { stubNetwork } from '@test/helpers/real-database'

const PHONES = [
  {
    name: 'Firefox on Android',
    userAgent:
      'Mozilla/5.0 (Android 16; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0',
    entry: 'Add app to Home screen',
  },
  {
    name: 'Safari on an iPhone',
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
    entry: 'Add to Home Screen',
  },
]

for (const { name, userAgent, entry } of PHONES) {
  test.describe(name, () => {
    test.use({
      userAgent,
      viewport: { width: 320, height: 568 },
      hasTouch: true,
    })

    test('Settings shows the way to the home screen', async ({ page }) => {
      await stubNetwork(page)
      await page.goto('/settings')
      const step = page.getByRole('listitem').filter({ hasText: entry })
      await step.scrollIntoViewIfNeeded()
      await expect(step).toBeInViewport({ ratio: 1 })
    })
  })
}
