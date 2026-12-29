import { test, expect, type Page } from '@playwright/test'
import { booking, fillPhone, flight, phone } from '@test/helpers/filled-trip'

test.use({ ...phone, trace: 'off' })
test.describe.configure({ retries: 0 })

async function changePaper(
  page: Page,
  colorScheme: 'dark' | 'light',
  reducedMotion: 'reduce' | 'no-preference',
) {
  const watch = await page.evaluateHandle(() => {
    const paper = document.querySelector('.paper-page')
    const link = document.querySelector('.booking-back a')
    const name = document.querySelector('.paper-title h1 bdi')
    if (!paper || !link || !name) throw new Error('The booking is missing.')
    const root = document.documentElement
    const sample = () => ({
      bg: getComputedStyle(paper).backgroundColor,
      link: getComputedStyle(link).color,
      name: getComputedStyle(name).color,
    })
    const frames: ReturnType<typeof sample>[] = []
    const change = new Promise<typeof frames>((resolve) => {
      const observer = new MutationObserver(() => {
        observer.disconnect()
        const read = () => {
          frames.push(sample())
          if (frames.length === 18) resolve(frames)
          else requestAnimationFrame(read)
        }
        requestAnimationFrame(read)
      })
      observer.observe(root, {
        attributes: true,
        attributeFilter: ['data-theme'],
      })
    })
    return { change }
  })
  await page.emulateMedia({ colorScheme, reducedMotion })
  await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme)
  const frames = await watch.evaluate((w) => w.change)
  await watch.dispose()
  return frames
}

for (const [width, height] of [
  [320, 568],
  [390, 664],
  [565, 900],
]) {
  test(
    'the link and title on both papers at ' + width,
    async ({ page, context }) => {
      test.setTimeout(120_000)
      await page.setViewportSize({ width, height })
      await fillPhone(page)
      for (const mode of ['reduce', 'zero', 'usual'] as const) {
        const reducedMotion = mode === 'usual' ? 'no-preference' : 'reduce'
        await page.emulateMedia({ colorScheme: 'light', reducedMotion })
        await page.goto(booking(flight))
        const back = page.getByRole('link', { name: 'Back to bookings' })
        await expect(back).toBeVisible()
        await expect(
          page.getByRole('button', { name: 'Edit', exact: true }),
        ).toBeVisible()
        if (mode === 'zero')
          await page.addStyleTag({
            content:
              '@media (prefers-reduced-motion: reduce) { *, *::before, *::after { transition-duration: 0s !important; } }',
          })
        await page.evaluate(async () => {
          await document.fonts.ready
        })
        const duration = await back.evaluate(
          (node) => getComputedStyle(node).transitionDuration,
        )
        await context.tracing.start({
          screenshots: true,
          snapshots: false,
          sources: false,
        })
        try {
          for (const colorScheme of ['dark', 'light'] as const) {
            const frames = await changePaper(page, colorScheme, reducedMotion)
            const bg =
              colorScheme === 'dark' ? 'rgb(20, 35, 41)' : 'rgb(248, 243, 228)'
            const ink =
              colorScheme === 'dark' ? 'rgb(246, 238, 219)' : 'rgb(23, 47, 54)'
            const wrong = frames
              .map(({ bg: paper, link, name }, i) =>
                paper === bg && (link !== ink || name !== ink) ? i : -1,
              )
              .filter((n) => n >= 0)
            const first = frames[0]
            const end = frames.at(-1)
            console.log(
              'THEME562',
              JSON.stringify({
                width,
                mode,
                colorScheme,
                duration,
                wrong,
                first,
                end,
              }),
            )
            await page.screenshot({
              path:
                'pictures/paper/' +
                [mode, width, colorScheme].join('-') +
                '.png',
            })
            expect.soft(end).toEqual({ bg, link: ink, name: ink })
            if (mode !== 'usual') expect.soft(wrong).toEqual([])
          }
        } finally {
          await context.tracing.stop({
            path: 'pictures/paper/' + mode + '-' + width + '.zip',
          })
        }
      }
    },
  )
}
