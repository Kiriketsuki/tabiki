import AxeBuilder from '@axe-core/playwright'
import { expect, type Page } from '@playwright/test'

/** Left out on purpose. The rule reads the hidden letters of the map as shown text. */
const LEFT_OUT = ['label-content-name-mismatch']

/** Names each serious fault for a screen reader or for the eyes, with its place. */
export async function seriousFaults(
  page: Page,
  screen: string,
): Promise<string[]> {
  if (screen.startsWith('shared trip,')) {
    const copy = page.getByRole('button', { name: 'Copy link', exact: true })
    console.log('Copy link before axe', screen, await copy.count())
  }
  const { violations } = await new AxeBuilder({ page })
    .exclude('.maplibregl-canvas')
    .disableRules(LEFT_OUT)
    .analyze()
  return violations
    .filter(({ impact }) => impact === 'serious' || impact === 'critical')
    .map(({ id, nodes }) => {
      const places = nodes.slice(0, 3).map(({ target }) => target.join(' '))
      return `${screen}: ${id} (${nodes.length}) at ${places.join(', ')}`
    })
}

/** A colour in the middle of its fade has no contrast of its own. */
async function endFades(page: Page): Promise<void> {
  const fades = () =>
    page.evaluate(() => {
      const open = document
        .getAnimations()
        .filter((animation) => animation instanceof CSSTransition)
      for (const fade of open) fade.finish()
      return open.length
    })
  await expect.poll(fades).toBe(0)
}

/** Checks the open screen by day and by night. The theme follows the phone. */
export async function expectNoFault(page: Page, screen: string): Promise<void> {
  const faults: string[] = []
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await expect(page.locator('html')).toHaveAttribute(
      'data-theme',
      colorScheme,
    )
    await endFades(page)
    faults.push(...(await seriousFaults(page, `${screen}, ${colorScheme}`)))
  }
  expect(faults).toEqual([])
}
