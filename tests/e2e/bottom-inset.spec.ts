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
  const geometry = () =>
    bar.evaluate((nav) => {
      const main = document.querySelector('main.app-shell__content')!
      const box = nav.getBoundingClientRect()
      const controls = [...nav.querySelectorAll('button, a')]
        .filter((element) => element.getClientRects().length)
        .map((element) => element.getBoundingClientRect())
      return {
        height: box.height,
        contentGap: box.top - main.getBoundingClientRect().bottom,
        bottomGap: innerHeight - box.bottom,
        smallestTarget: Math.min(
          ...controls.map((item) => Math.min(item.width, item.height)),
        ),
        clearance:
          innerHeight - Math.max(...controls.map((item) => item.bottom)),
      }
    })
  const baseline = {
    height: 64,
    contentGap: 0,
    bottomGap: 0,
    smallestTarget: 48,
    clearance: 8,
  }
  await expect.poll(geometry).toEqual(baseline)

  const phone = await page.context().newCDPSession(page)
  await phone.send('Emulation.setSafeAreaInsetsOverride', {
    insets: { bottom: 34 },
  })
  // The system takes 34 pixels. Two more finish the four pixel grid.
  await expect
    .poll(geometry)
    .toEqual({ ...baseline, height: 100, clearance: 44 })
})

test('the open actions clear the current line and the trip dialog returns focus', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 664 })
  await page.goto('/')
  const bar = page.locator('nav.tab-bar')
  const trigger = bar.locator('.radial-fab__button')
  await trigger.press('Enter')
  const start = bar.getByRole('button', { name: 'Start a new trip' })
  await expect(start).toBeVisible()
  const line = await bar
    .getByRole('link', { name: 'Trips' })
    .evaluate((link) => {
      const marker = getComputedStyle(link, '::before')
      return link.getBoundingClientRect().top + parseFloat(marker.top)
    })
  const bottom = await start.evaluate(
    (button) => button.getBoundingClientRect().bottom,
  )
  expect(line - bottom).toBe(4)
  await page.keyboard.press('ArrowLeft')
  await expect(start).toBeFocused()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'New trip' })
  await expect(dialog.getByLabel('Name')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(trigger).toBeFocused()
})
