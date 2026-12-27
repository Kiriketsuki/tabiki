import { test } from '../e2e/fixtures'
import { record } from './record'
import { writeFileSync } from 'node:fs'

const phase = process.env.MOTION_PHASE || 'after'
for (const [device, width, height] of [
  ['desktop', 1440, 900],
  ['phone', 390, 844],
] as const) {
  test(device, async ({ seededPage: page }) => {
    await page.setViewportSize({ width, height })
    if (phase === 'reduced')
      await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await page.getByText('Japan 2026', { exact: true }).first().waitFor()
    await page.evaluate(() => document.fonts.ready)
    await record(page, 'docs/motion/' + phase + '-' + device + '.mp4')
    const measures = []
    for (let run = 0; run < (phase === 'reduced' ? 1 : 10); run++) {
      for (const [action, trigger, selector, event] of [
        ['open menu', '.radial-fab__button', '.radial-fab__radial', 'click'],
        ['close menu', '.radial-fab__button', '.radial-fab__radial', 'click'],
        ['settings route', 'a[aria-label="Settings"]', 'main', 'click'],
        ['trips route', 'a[aria-label="Trips"]', 'main', 'click'],
        ['compass focus', 'a[aria-label="Trips"]', '.kim-compass-0', 'focus'],
      ]) {
        const row = await page.evaluate(
          async ({ action, trigger, selector, event }) => {
            const target = document.querySelector<HTMLElement>(trigger)!
            const surface = document.querySelector<HTMLElement>(selector)!
            const shifts: number[] = []
            const observer = new PerformanceObserver((list) => {
              for (const entry of list.getEntries())
                shifts.push(
                  (entry as PerformanceEntry & { value: number }).value,
                )
            })
            observer.observe({ type: 'layout-shift' })
            function signature() {
              const el =
                selector === 'main'
                  ? surface.firstElementChild || surface
                  : surface
              const css = getComputedStyle(el)
              return [
                el.className,
                css.opacity,
                css.transform,
                css.getPropertyValue('--rfab-sweep'),
                document.activeElement === target,
              ].join('|')
            }
            target.blur()
            const initial = signature()
            const start = performance.now()
            if (event === 'focus') target.focus({ preventScroll: true })
            else target.click()
            let first: number | null = null
            let last = initial,
              settled = 0,
              stable = 0,
              frames = 0
            let elapsed = 0
            do {
              await new Promise(requestAnimationFrame)
              elapsed = performance.now() - start
              const current = signature()
              if (current !== last) {
                first ??= elapsed
                settled = elapsed
                stable = 0
              } else stable++
              frames++
              last = current
            } while (
              (stable < 4 ||
                elapsed < 100 ||
                surface
                  .getAnimations({ subtree: true })
                  .some(
                    (a) =>
                      a.effect?.getTiming().iterations !== Infinity &&
                      a.playState === 'running',
                  )) &&
              elapsed < 1600
            )
            observer.disconnect()
            return {
              action,
              first,
              settled,
              fps: (frames * 1000) / elapsed,
              shift: shifts.reduce((a, b) => a + b, 0),
            }
          },
          { action, trigger, selector, event },
        )
        measures.push(row)
      }
    }
    writeFileSync(
      'docs/motion/' + phase + '-' + device + '.json',
      JSON.stringify(measures, null, 2),
    )
  })
}
