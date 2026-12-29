import { expect, test } from '@playwright/test'
import axe from 'axe-core'
import { faultsInBothThemes } from '@test/helpers/accessibility'
import { booking, fillPhone, flight, phone } from '@test/helpers/filled-trip'

test.use({ ...phone, reducedMotion: 'reduce' })

test('each scan sees a new fault and its repair in the same page', async ({
  page,
}) => {
  await page.goto('/privacy.html')
  await page.setContent(`<!doctype html>
    <html lang="en"><head><title>Test</title>
    <style>
      body { color: black; background: white; }
      @media (prefers-color-scheme: light) {
        #pale { color: #ddd; }
        #empty { display: none; }
      }
    </style></head>
    <body><main><h1>Sample</h1><p id="pale">Words on paper</p>
    <button id="empty"></button></main></body></html>`)
  const first = await faultsInBothThemes(page, 'sample')
  expect(first).toEqual([
    expect.stringContaining('sample, light: color-contrast'),
    expect.stringContaining('sample, dark: button-name'),
  ])
  const checker = await page.evaluateHandle(() => {
    if (!('axe' in window)) throw new Error('The page has no checker.')
    return window.axe
  })
  await page.locator('#pale').evaluate((node) => node.removeAttribute('id'))
  await page.locator('#empty').evaluate((node) => {
    node.textContent = 'Back'
  })
  expect(await faultsInBothThemes(page, 'repaired')).toEqual([])
  expect(
    await checker.evaluate((old) => 'axe' in window && old !== window.axe),
  ).toBe(true)
  await page.locator('#empty').evaluate((node) => {
    node.textContent = ''
    node.removeAttribute('id')
  })
  expect(await faultsInBothThemes(page, 'again')).toEqual([
    expect.stringContaining('again, light: button-name'),
    expect.stringContaining('again, dark: button-name'),
  ])
})

test('the booking link on a change of paper', async ({ page }) => {
  test.setTimeout(120_000)
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
  await fillPhone(page)
  const back = page.getByRole('link', { name: 'Back to bookings' })
  const measure = () =>
    back.evaluate(async (link) => {
      const paper = link.closest('.paper-page')
      if (!paper || !('axe' in window)) throw new Error('Missing paper or axe')
      const read = () => [
        getComputedStyle(link).color,
        getComputedStyle(paper).backgroundColor,
      ]
      const checker = window.axe as typeof axe
      const before = read()
      const result = await checker.run(document, {
        runOnly: { type: 'rule', values: ['color-contrast'] },
      })
      const fail = result.violations[0]?.nodes.length ?? 0
      const checks = [
        ...result.violations,
        ...result.passes,
        ...result.incomplete,
      ]
      const first = checks
        .flatMap((rule) => rule.nodes)
        .find(
          (n) =>
            n.html.startsWith('<a ') && n.html.includes('data-kind="quiet"'),
        )
      const data = first?.any[0]?.data as
        | {
            fgColor?: string
            bgColor?: string
            contrastRatio?: number
          }
        | undefined
      return {
        before,
        after: read(),
        fail,
        found: !!first,
        fg: data?.fgColor,
        bg: data?.bgColor,
        ratio: data?.contrastRatio,
      }
    })
  for (let visit = 0; visit < 3; visit++) {
    await page.goto(booking(flight))
    await expect(back).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Edit', exact: true }),
    ).toBeVisible()
    await page.evaluate(axe.source)
    await measure()
    for (let cycle = 0; cycle < 4; cycle++) {
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
        await expect(page.locator('html')).toHaveAttribute(
          'data-theme',
          colorScheme,
        )
        await page.evaluate(async () => {
          await document.fonts.ready
          const frame = () =>
            new Promise<void>((done) => requestAnimationFrame(() => done()))
          await frame()
          for (const fade of document.getAnimations()) {
            if (fade instanceof CSSTransition) fade.finish()
          }
          await frame()
        })
        const first = await measure()
        await page.screenshot({
          path: `pictures/ink/${visit}-${cycle}-${colorScheme}.png`,
        })
        const painted = await measure()
        await page.evaluate(axe.source)
        const fresh = await measure()
        console.log(
          'PAPER562',
          JSON.stringify({ visit, cycle, colorScheme, first, painted, fresh }),
        )
        const colors =
          colorScheme === 'light'
            ? ['rgb(23, 47, 54)', 'rgb(248, 243, 228)']
            : ['rgb(246, 238, 219)', 'rgb(20, 35, 41)']
        expect(painted.before).toEqual(colors)
        expect(painted.after).toEqual(colors)
        expect(fresh.before).toEqual(colors)
        expect(fresh.after).toEqual(colors)
        expect.soft(fresh.fail).toBe(0)
      }
    }
  }
})
