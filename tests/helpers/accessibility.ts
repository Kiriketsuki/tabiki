import AxeBuilder from '@axe-core/playwright'
import { expect, type Page } from '@playwright/test'
import axe from 'axe-core'

/** Keep every A and AA rule, even when axe calls the fault small. */
const levels = /^wcag2(?:1|2)?aa?$/

async function scan(page: Page) {
  const options: axe.RunOptions = { resultTypes: ['violations'] }
  // The Playwright adapter also collects results from frames on other origins.
  if (page.frames().length > 1)
    return (await new AxeBuilder({ page }).options(options).analyze())
      .violations

  // For a single document we only need to send the script once per scan.
  await page.evaluate(axe.source)
  return page.evaluate(async (options) => {
    if (!('axe' in window)) throw new Error('The page could not load axe.')
    const checker = window.axe as typeof axe
    return (await checker.run(document, options)).violations
  }, options)
}

async function faultsInTheme(page: Page, screen: string): Promise<string[]> {
  const violations = await scan(page)
  return violations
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

async function waitForPaper(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const frame = () =>
      new Promise<void>((done) => requestAnimationFrame(() => done()))
    await document.fonts.ready
    // The media change and the new style can reach WebKit in separate frames.
    await frame()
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
    await waitForPaper(page)
    faults.push(...(await faultsInTheme(page, `${screen}, ${colorScheme}`)))
  }
  return faults
}

export async function expectNoFault(page: Page, screen: string): Promise<void> {
  expect(await faultsInBothThemes(page, screen)).toEqual([])
}
