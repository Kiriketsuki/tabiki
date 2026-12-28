import { Given, Then, When } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import type { TrKipWorld } from '../support/world'

const day = (world: TrKipWorld) =>
  world.page.getByRole('button', { name: /Day 1 .*Arrive in Lisbon/ })

Given(
  'I open the separate paper sample for Portugal',
  async function (this: TrKipWorld) {
    // The sample lives outside the production bundle. Close Vite after loading it.
    const { createServer } = await import('vite')
    const server = await createServer({
      optimizeDeps: { entries: ['tests/fixtures/paper/index.html'] },
      server: {
        host: '127.0.0.1',
        port: 0,
        open: false,
        hmr: false,
        watch: null,
      },
      logLevel: 'error',
    })
    try {
      await server.listen()
      await this.page.setViewportSize({ width: 390, height: 664 })
      await this.page.goto(
        server.resolvedUrls!.local[0] + 'tests/fixtures/paper/',
      )
      await expect(day(this)).toBeVisible()
      await this.page.evaluate(() => document.fonts.ready.then(() => true))
    } finally {
      await server.close()
    }
  },
)

When('I open the flight from the day index', async function (this: TrKipWorld) {
  await day(this).focus()
  await this.page.keyboard.press('Enter')
})

Then(
  'the paper window shows the booking code',
  async function (this: TrKipWorld) {
    await expect(this.page.getByRole('dialog')).toContainText('EXAMPLE1')
  },
)

Then(
  'Escape returns focus to the same day row',
  async function (this: TrKipWorld) {
    await this.page.keyboard.press('Escape')
    await expect(day(this)).toBeFocused()
  },
)

Then(
  'the current trip tab has room on both sides',
  async function (this: TrKipWorld) {
    const bar = this.page.getByRole('navigation', { name: 'Main navigation' })
    await expect(bar.getByRole('link', { name: 'Trips' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    const boxes = await bar.locator('a, button').evaluateAll((controls) =>
      controls.map((control) => {
        const { left, right, width, height } = control.getBoundingClientRect()
        return { left, right, width, height }
      }),
    )
    expect(boxes).toHaveLength(4)
    for (const [i, box] of boxes.entries()) {
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(48)
      if (i) expect(box.left - boxes[i - 1].right).toBeGreaterThanOrEqual(8)
    }
  },
)
