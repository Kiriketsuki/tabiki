/** Look at the restore choices and the map tools in the same phone sizes. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { expect, test, type Page, type Locator } from '@playwright/test'
import { sampleDevice } from '@test/helpers/backup-device'
import { fillPhone, phone, restore, trip } from '@test/helpers/filled-trip'
import { instantAt } from '@/shared/clock'

test.use({ ...phone, reducedMotion: 'reduce' })
test.describe.configure({ retries: 0, timeout: 180_000 })
async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise<void>((done) =>
      requestAnimationFrame(() => requestAnimationFrame(() => done())),
    )
    for (const effect of document.getAnimations())
      if (effect instanceof CSSTransition) effect.finish()
  })
}
async function visible(el: Locator) {
  return el.evaluate((e) => {
    const rect = e.getBoundingClientRect()
    const frame = e.closest('.paper-window')?.getBoundingClientRect()
    const within = (x: number, y: number) =>
      e.contains(document.elementFromPoint(x, y))
    const x = rect.left + rect.width / 2
    return {
      active: document.activeElement === e,
      focus: e.matches(':focus-visible'),
      label: e.textContent?.trim().slice(0, 26),
      head: within(x, rect.top + 2),
      middle: within(x, rect.top + rect.height / 2),
      tail: within(x, rect.bottom - 2),
      y: rect.top,
      bottom: rect.bottom,
      frame: frame ? [frame.top, frame.bottom] : null,
      css: getComputedStyle(e).fontSize,
    }
  })
}
const root = 'pictures/buttons'
mkdirSync(root, { recursive: true })
for (const [stage, port] of [
  ['before', 4174],
  ['after', 4173],
] as const) {
  test.describe(stage, () => {
    test.use({ baseURL: 'http://127.0.0.1:' + port })
    const dir = root + '/' + stage
    mkdirSync(dir, { recursive: true })
    for (const width of [320, 390, 565]) {
      for (const size of [100, 200, 312]) {
        test(
          'a choice at ' + width + ' with ' + size + '% text',
          async ({ page }) => {
            test.skip(
              stage === 'before' && !process.env.CHECK_USUAL,
              'A second build only in Chromium and Firefox.',
            )
            const table: Record<string, unknown> = {}
            const view = {
              width,
              height: width === 320 ? 568 : width === 390 ? 844 : 800,
            }
            await page.setViewportSize(view)
            await fillPhone(page)
            const { backup, sql } = await sampleDevice()
            const file = Buffer.from(await backup.create())
            sql.close()
            await page.addInitScript((n) => {
              const rescale = () =>
                document.documentElement?.style.setProperty(
                  'font-size',
                  n + '%',
                )
              rescale()
              new MutationObserver(rescale).observe(document, {
                childList: true,
              })
            }, size)
            await restore(page, file)
            const active = page.getByRole('dialog')
            const panel = page.locator('.restore-dialog .paper-window')
            const replace = active.getByRole('button', {
              name: 'Replace with the backup',
            })
            const keep = active.getByRole('button', { name: 'Keep my trip' })
            await expect(replace).toBeEnabled()
            await page.evaluate(
              (n) => (document.documentElement.style.fontSize = n + '%'),
              size,
            )
            await settle(page)
            const record = async (name: string, el: Locator) => {
              await settle(page)
              const label = [name, size, width].join('-')
              const data = await visible(el)
              table[label] = data
              writeFileSync(
                dir + '/' + width + '-' + size + '.json',
                JSON.stringify(table),
              )
              if (name === 'keep') return
              for (const colorScheme of ['light', 'dark'] as const) {
                await page.emulateMedia({
                  colorScheme,
                  reducedMotion: 'reduce',
                })
                await expect(page.locator('html')).toHaveAttribute(
                  'data-theme',
                  colorScheme,
                )
                await settle(page)
                await page.screenshot({
                  path: dir + '/' + label + '-' + colorScheme + '.png',
                  animations: 'disabled',
                })
              }
              if (name === 'replace' && stage === 'after') {
                expect.soft(data.active).toBe(true)
                expect.soft(data.head && data.tail).toBe(true)
              }
            }
            await record('keep', keep)
            await replace.focus()
            await record('replace', replace)
            await panel.evaluate((el) =>
              el.scrollTo({ top: 0, behavior: 'instant' }),
            )
            await record('question', panel.locator('header h2'))
          },
        )
      }
    }
  })
}
test('after reading busy areas the same person can open the plan', async ({
  page,
}) => {
  await fillPhone(page)
  await page.clock.setFixedTime(
    instantAt('2027-05-13', '13:30', 'Europe/Lisbon'),
  )
  const facts: Record<string, unknown> = {}
  const view = page.getByRole('tabpanel')
  const tools = page.getByRole('region', { name: 'Find a place' })
  const open = page.getByRole('button', { name: 'Find a place' })
  for (const size of [200, 312]) {
    await page.goto(trip)
    await open.press('Enter')
    const busy = tools.getByRole('button', { name: 'Busy areas', exact: true })
    await expect(busy).toBeEnabled()
    await busy.press('Enter')
    const places = tools.getByRole('button', { name: 'Places to find' })
    await expect(places).toBeVisible()
    await page.setViewportSize({ width: 320, height: 568 })
    await page.evaluate(
      (n) => (document.documentElement.style.fontSize = n + '%'),
      size,
    )
    const save = async (label: string, focus: Locator) => {
      await settle(page)
      const h = await view.evaluate((el) => el.clientHeight)
      const point = await visible(focus)
      const name = label + '-' + size
      facts[name] = { h, ...point }
      writeFileSync(root + '/busy.json', JSON.stringify(facts))
      await page.screenshot({ path: root + '/' + name + '.png' })
    }
    await settle(page)
    await page.waitForTimeout(600)
    await save('open', busy)
    await places.focus()
    await settle(page)
    await save('choice', places)
    await page.keyboard.press('Escape')
    await expect(tools).toHaveCount(0)
    await expect(open).toBeFocused()
    await page.waitForTimeout(600)
    await save('closed', open)
    const next = page.locator('.open-day__stops button').first()
    await next.focus()
    await settle(page)
    await save('stop', next)
    await expect
      .poll(() => view.evaluate((el) => el.clientHeight))
      .toBeGreaterThan(47)
    await next.press('Enter')
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(next).toBeFocused()
    await page.setViewportSize(phone.viewport)
  }
})
