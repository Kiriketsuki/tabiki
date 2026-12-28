import { expect, test } from '@playwright/test'
import { saveTiles, serveTiles } from '@test/helpers/map-tiles'

// Temporary. It shows what WebKit keeps of a saved map.
for (const serviceWorkers of ['allow', 'block'] as const) {
  test.describe(serviceWorkers, () => {
    test.use({ serviceWorkers })
    test('what WebKit keeps', async ({ page }) => {
      await serveTiles(page)
      await page.goto('/settings')
      await saveTiles(page, 'portugal-sample', [{ lat: 41.1462, lng: -8.6119 }])
      const look = () =>
        page.evaluate(async () => {
          const names = await caches.keys()
          const name = names.find((name) => name.startsWith('tabiki-map-'))
          if (!name) return { names }
          const cache = await caches.open(name)
          const keys = await cache.keys()
          const answer = await cache.match('/__map/14/7800/6133')
          return {
            names,
            has: await caches.has(name),
            keys: keys.length,
            first: keys[0]?.url,
            status: answer?.status,
            length: answer?.headers.get('Content-Length'),
            bytes: (await answer?.arrayBuffer())?.byteLength,
          }
        })
      console.log('BEFORE', serviceWorkers, JSON.stringify(await look()))
      await page.goto('/')
      console.log('AFTER', serviceWorkers, JSON.stringify(await look()))
      expect(1).toBe(1)
    })
  })
}
