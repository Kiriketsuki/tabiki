/**
 * Issue 31: the reset must not switch off the margin classes of Tailwind.
 */
import { test, expect } from './fixtures'

test.describe('Margin classes', () => {
  test('mt-4 gives an element a margin of 16px', async ({ emptyPage }) => {
    await emptyPage.goto('/import')
    await expect(
      emptyPage.getByRole('heading', { name: 'Import trip' }),
    ).toBeVisible()
    const marginTop = await emptyPage.evaluate(() => {
      const element = document.createElement('p')
      element.className = 'mt-4'
      document.body.append(element)
      return getComputedStyle(element).marginTop
    })
    expect(marginTop).toBe('16px')
  })

  test('mx-auto centres the import page on a wide screen', async ({
    emptyPage,
  }) => {
    await emptyPage.setViewportSize({ width: 1440, height: 900 })
    await emptyPage.goto('/import')
    const flow = emptyPage.locator('.import-flow')
    await expect(flow).toBeVisible()
    await expect(async () => {
      const box = await flow.boundingBox()
      if (!box) throw new Error('The import page has no dimensions')
      const right = 1440 - box.x - box.width
      expect(Math.abs(box.x - right)).toBeLessThanOrEqual(1)
    }).toPass({ timeout: 5000 })
  })
})
