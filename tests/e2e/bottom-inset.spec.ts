import { expect, test } from '@playwright/test'

// Firefox for Android has its own rule in `tokens.css`. Only a real phone shows it.
test('the tabs stay above the line at the bottom of an iPhone', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Only Chromium can set insets.')
  await page.setViewportSize({ width: 390, height: 664 })
  await page.goto('/')
  const bar = page.locator('.tab-bar')
  const height = async () => (await bar.boundingBox())?.height
  await expect.poll(height).toBe(61)

  const phone = await page.context().newCDPSession(page)
  await phone.send('Emulation.setSafeAreaInsetsOverride', {
    insets: { bottom: 34 },
  })
  await expect.poll(height).toBe(95)
})
