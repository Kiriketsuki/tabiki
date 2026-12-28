/** Issue 359: the icon, the bar of the browser and the start picture have the paper colours. */
import { expect, test } from './fixtures'

const PAPER = {
  light: { hex: '#f8f3e4', rgb: 'rgb(248, 243, 228)' },
  dark: { hex: '#142329', rgb: 'rgb(20, 35, 41)' },
} as const

test.use({ serviceWorkers: 'block' })

test('the app on the home screen has the paper colour and its icons', async ({
  emptyPage: page,
}) => {
  await page.goto('/')
  const link = page.locator('link[rel="manifest"]')
  const path = (await link.getAttribute('href'))!
  const manifest = (await (await page.request.get(path)).json()) as {
    theme_color: string
    background_color: string
    icons: { src: string; sizes: string }[]
  }
  expect(manifest.theme_color).toBe(PAPER.light.hex)
  expect(manifest.background_color).toBe(PAPER.light.hex)
  expect(manifest.icons.length).toBeGreaterThan(0)
  for (const { src, sizes } of manifest.icons) {
    const width = await page.evaluate(async (url) => {
      const picture = new Image()
      picture.src = url
      await picture.decode()
      return picture.naturalWidth
    }, src)
    expect(`${width}x${width}`).toBe(sizes)
  }
})

for (const theme of ['light', 'dark'] as const) {
  const { hex, rgb } = PAPER[theme]
  const other = theme === 'light' ? 'dark' : 'light'

  // The prepared pages open without the real database, so nothing holds their start.
  test(`the start in the ${theme} theme shows only its own paper`, async ({
    page,
  }) => {
    // The choice in the app must win over the setting of the phone.
    await page.emulateMedia({ colorScheme: other })
    await page.addInitScript((name) => {
      localStorage.setItem('trkip:theme', name)
      const seen: string[] = []
      Object.assign(window, { seen })
      new PerformanceObserver(() => {
        const note = () => {
          seen.push(getComputedStyle(document.documentElement).backgroundColor)
          if (seen.length < 30) requestAnimationFrame(note)
        }
        note()
      }).observe({ type: 'paint', buffered: true })
    }, theme)
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    await page.route('**/*.wasm', async (route) => {
      await held
      await route.continue()
    })
    await page.goto('/', { waitUntil: 'domcontentloaded' })

    const start = page.locator('.boot')
    await expect(start.getByText('Tabiki', { exact: true })).toBeVisible()
    await expect(start.getByText('Opening your trips.')).toBeVisible()
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
      'content',
      hex,
    )
    const read = () =>
      page.evaluate(() => (window as unknown as { seen: string[] }).seen)
    await expect
      .poll(async () => (await read()).length)
      .toBeGreaterThanOrEqual(30)
    const seen = await read()
    expect(new Set(seen)).toEqual(new Set([rgb]))
    release()
  })
}

test('the bar of the browser follows a new choice of colours', async ({
  emptyPage: page,
}) => {
  await page.goto('/settings')
  const bar = page.locator('meta[name="theme-color"]')
  await page.getByRole('button', { name: 'Dark', exact: true }).click()
  await expect(bar).toHaveAttribute('content', PAPER.dark.hex)
  await page.getByRole('button', { name: 'Light', exact: true }).click()
  await expect(bar).toHaveAttribute('content', PAPER.light.hex)
})
