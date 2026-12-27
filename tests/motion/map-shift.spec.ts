import { expect, test } from '../e2e/fixtures'
import { writeFileSync } from 'node:fs'
test('attribute phone map displacement', async ({ seededPage: page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route('https://tiles.openfreemap.org/**', (r) =>
    r.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  )
  await page.goto('/trips/japan-2026')
  const pill = page.getByTestId('map-layer-control-pill')
  await pill.waitFor()
  await page.waitForTimeout(700)
  const evidence = page.evaluate(
    () =>
      new Promise((resolve) => {
        const entries: unknown[] = []
        const observer = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            const e = entry as PerformanceEntry & {
              value: number
              hadRecentInput: boolean
              sources: Array<{
                node: Element | null
                previousRect: DOMRect
                currentRect: DOMRect
              }>
            }
            entries.push({
              score: e.value,
              recentInput: e.hadRecentInput,
              sources: e.sources.map((s) => ({
                node: s.node?.nodeName,
                cls: s.node?.getAttribute?.('class')?.slice(0, 100),
                from: s.previousRect.toJSON(),
                to: s.currentRect.toJSON(),
              })),
            })
          }
        })
        observer.observe({ type: 'layout-shift' })
        setTimeout(() => {
          observer.disconnect()
          resolve(entries)
        }, 1500)
      }),
  )
  await pill.click()
  await page.waitForTimeout(500)
  await page.getByTestId('map-layer-control-collapse').click()
  const entries = await evidence
  if (process.env.MOTION_PHASE !== 'before') expect(entries).toEqual([])
  writeFileSync('docs/motion/map-shift.json', JSON.stringify(entries, null, 2))
})
