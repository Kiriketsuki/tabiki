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
  equal(await tab.getByRole('table').count(), 4)
  for (const width of [390, 1440]) {
    await tab.setViewportSize({ width, height: 900 })
    ok(
      await tab.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    )
    await tab.screenshot({
      path: `pictures/history-${width}.png`,
      fullPage: true,
    })
  }
  equal(requests.length, 0)
} finally {
  await browser.close()
}
