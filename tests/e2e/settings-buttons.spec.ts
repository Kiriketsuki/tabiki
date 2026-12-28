/** The buttons in Settings take half a line or a full line, and nothing else. */
import { expect, test } from './fixtures'

for (const [width, height] of [
  [320, 568],
  [390, 664],
  [565, 1030],
]) {
  test(`the buttons have two widths at ${width} px`, async ({
    emptyPage: page,
  }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/settings')
    const line = (await page
      .locator('.settings__section')
      .first()
      .boundingBox())!.width
    const buttons = page.locator('.settings__section .paper-button:visible')
    expect(await buttons.count()).toBeGreaterThanOrEqual(4)
    for (const button of await buttons.all()) {
      const part = (await button.boundingBox())!.width / line
      expect(part > 0.97 || (part > 0.45 && part <= 0.5)).toBe(true)
    }
  })
}

test('the warning of the backup is in view, and the rest opens with a key', async ({
  emptyPage: page,
}) => {
  await page.setViewportSize({ width: 390, height: 664 })
  await page.goto('/settings')
  await expect(page.getByText('Keep it private.')).toBeInViewport({ ratio: 1 })
  const rest = page.getByText('until you stop the link')
  await expect(rest).toBeHidden()
  await page.getByText('What is in the file?').press('Enter')
  await expect(rest).toBeVisible()
})
