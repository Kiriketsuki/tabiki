import AxeBuilder from '@axe-core/playwright'
import { expect, type Page } from '@playwright/test'

/** Keep every A and AA rule, even when axe calls the fault small. */
const levels = /^wcag2(?:1|2)?aa?$/

async function faultsInTheme(page: Page, screen: string): Promise<string[]> {
  // On a single page axe can finish in place. With frames it needs a new page
  // to collect the results, including those from another origin.
  const scan = () =>
    new AxeBuilder({ page })
      .setLegacyMode(page.frames().length === 1)
      .options({ resultTypes: ['violations'] })
  const { violations } = await scan().analyze()
  let faults = violations
  if (
    page.context().browser()?.browserType().name() === 'webkit' &&
    violations.some(({ id }) => id === 'color-contrast')
  ) {
    // On a change of theme, WebKit can give axe the old ink on the new paper.
    // Ask it to paint, then check every colour again. Keep all other findings.
    await page.screenshot()
    const contrast = await scan().withRules('color-contrast').analyze()
    faults = [
      ...violations.filter(({ id }) => id !== 'color-contrast'),
      ...contrast.violations,
    ]
  }
  return faults
    .filter(
      ({ impact, tags }) =>
        impact === 'serious' ||
        impact === 'critical' ||
        tags.some((tag) => levels.test(tag)),
    )
    .map(({ id, nodes }) => {
      const places = nodes.slice(0, 3).map(({ target }) => target.join(' '))
      return `${screen}: ${id} (${nodes.length}) at ${places.join(', ')}`
    })
}

/** A colour in the middle of its fade has no contrast of its own. */
async function endFades(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const frame = () =>
      new Promise<void>((done) => requestAnimationFrame(() => done()))
    await document.fonts.ready
    // The media change and the new style can reach WebKit in separate frames.
    await frame()
    for (const fade of document.getAnimations()) {
      if (fade instanceof CSSTransition) fade.finish()
    }
    await frame()
  })
}

/** Checks the open screen by day and by night. The theme follows the phone. */
export async function faultsInBothThemes(
  page: Page,
  screen: string,
): Promise<string[]> {
  const faults: string[] = []
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    // The privacy page uses the colour scheme of the browser directly.
    if (new URL(page.url()).pathname !== '/privacy.html') {
      await expect(page.locator('html')).toHaveAttribute(
        'data-theme',
        colorScheme,
      )
    }
    await endFades(page)
    faults.push(...(await faultsInTheme(page, `${screen}, ${colorScheme}`)))
  }
  return faults
}

export async function expectNoFault(page: Page, screen: string): Promise<void> {
  expect(await faultsInBothThemes(page, screen)).toEqual([])
}
