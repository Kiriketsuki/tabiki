import type { Page } from '@playwright/test'

interface FrameSample {
  first: number | null
  settled: number
  fps: number
  shift: number
}

declare global {
  interface Window {
    motionSample: Promise<FrameSample>
  }
}
export function sampler(page: Page) {
  const rows: Array<FrameSample & { action: string }> = []
  async function measure(
    action: string,
    selector: string,
    act: () => Promise<unknown>,
    event = 'click',
  ) {
    await page.evaluate(
      ({ selector, event, minimum }) => {
        window.motionSample = new Promise((resolve) => {
          const sample = () =>
            Array.from(document.querySelectorAll(selector), (el) => {
              const css = getComputedStyle(el)
              return [
                css.opacity,
                css.transform,
                css.scale,
                css.outlineStyle,
                css.outlineWidth,
                Math.round(el.getBoundingClientRect().top),
                css.color,
                css.backgroundColor,
                Math.round(el.getBoundingClientRect().height),
                el.textContent,
              ].join('|')
            }).join('/')
          let previous = sample()
          document.addEventListener(
            event,
            () => {
              let first: number | null = null,
                settled = 0,
                stable = 0,
                frames = 0
              const start = performance.now()
              let shift = 0
              const observer = new PerformanceObserver((l) => {
                for (const e of l.getEntries())
                  shift += (e as PerformanceEntry & { value: number }).value
              })
              observer.observe({ type: 'layout-shift' })
              function tick() {
                const elapsed = performance.now() - start
                const value = sample()
                if (value !== previous) {
                  first ??= elapsed
                  settled = elapsed
                  stable = 0
                } else stable++
                previous = value
                frames++
                if ((elapsed < minimum || stable < 5) && elapsed < 1200)
                  requestAnimationFrame(tick)
                else {
                  observer.disconnect()
                  resolve({
                    first,
                    settled,
                    shift,
                    fps: (1000 * frames) / elapsed,
                  })
                }
              }
              requestAnimationFrame(tick)
            },
            { capture: true, once: true },
          )
        })
      },
      { selector, event, minimum: action === 'loading trips' ? 750 : 400 },
    )
    await act()
    const result = await page.evaluate(() => window.motionSample)
    rows.push({ action, ...result })
  }
  return { rows, measure }
}
