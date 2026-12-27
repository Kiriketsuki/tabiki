import { expect, test } from '@playwright/test'

const LINE = 'Tabiki now works without a signal.'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

test('says once that the app works without a signal, and it does', async ({
  page,
  context,
}) => {
  await page.goto('/')
  const line = page.getByText(LINE)
  await expect(line).toBeVisible({ timeout: 30_000 })
  // The line lies over the page, so it must not take a tap.
  await expect(line).toHaveCSS('pointer-events', 'none')

  await context.setOffline(true)
  await page.reload()
  await page.getByRole('link', { name: 'Settings' }).tap()
  await expect(
    page.getByText('Tabiki works without a signal on this device.'),
  ).toBeVisible()
  await expect(line).toHaveCount(0)
})
