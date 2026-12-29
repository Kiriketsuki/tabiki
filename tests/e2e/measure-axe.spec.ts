import { expect, test } from '@playwright/test'
import { faultsInBothThemes } from '@test/helpers/accessibility'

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
    await checker.evaluate((old) => 'axe' in window && old === window.axe),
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
