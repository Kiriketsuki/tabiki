import { equal, ok } from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'

const browser = await chromium.launch()
try {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    offline: true,
  })
  const tab = await context.newPage()
  const requests: string[] = []
  tab.on('request', (request) => {
    if (!request.url().startsWith('file:'))
      requests.push(request.resourceType())
  })
  await tab.goto(pathToFileURL('out/history/index.html').href)
  for (const width of [390, 1440]) {
    await tab.setViewportSize({ width, height: 900 })
    const other = tab.getByRole('link', { name: 'Other measures' })
    equal(await tab.getByRole('table').count(), (await other.count()) ? 4 : 3)
    equal(await tab.getByText('offline.bytes').count(), 0)
    ok(await tab.locator('.verdict').isVisible())
    ok(
      await tab.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    )
    if (width === 390) {
      ok(
        await tab.locator('nav a').evaluateAll((links) =>
          links.every((link) => {
            const label = document.createRange()
            label.selectNodeContents(link.firstChild!)
            const time = link.querySelector('strong')!.getBoundingClientRect()
            return label.getBoundingClientRect().right + 8 <= time.left
          }),
        ),
      )
      ok(
        await tab.locator('tbody').evaluateAll((tables) =>
          tables.every((body) => {
            const row = body.querySelector('tr')!.getBoundingClientRect()
            return (
              row.right <= innerWidth &&
              row.right <= body.getBoundingClientRect().right + 1
            )
          }),
        ),
      )
    }
    await tab.screenshot({
      path: `pictures/history-${width}.png`,
      fullPage: true,
    })
  }
  equal(requests.length, 0)
} finally {
  await browser.close()
}
