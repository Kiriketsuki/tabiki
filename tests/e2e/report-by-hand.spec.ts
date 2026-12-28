import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { stubNetwork } from '@test/helpers/real-database'

async function settings(page: Page) {
  await stubNetwork(page)
  await page.addInitScript(() => {
    localStorage.setItem('tabiki:told-works-without-signal', '1')
    Object.defineProperty(navigator, 'canShare', { value: undefined })
  })
  await page.goto('/settings')
  await expect(page.getByRole('button', { name: 'Restore' })).toBeEnabled()
  await page.evaluate(() => document.fonts.ready)
}

for (const width of [320, 390]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`read and save a report at ${width} in ${colorScheme}`, async ({
      page,
      browserName,
      context,
    }) => {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 844 })
      await page.emulateMedia({ colorScheme })
      await settings(page)
      const picture = (name: string) =>
        page.screenshot({
          path: `pictures/${name}-${browserName}-${width}-${colorScheme}.png`,
        })
      await page.locator('.settings__version').scrollIntoViewIfNeeded()
      await picture('settings')
      const open = page.getByRole('button', { name: 'Make a report' })
      await expect(open).toBeVisible()
      await expect(
        page.getByRole('heading', { name: 'Something is wrong?' }),
      ).toBeVisible()
      await context.setOffline(true)
      await open.click()
      const dialog = page.getByRole('dialog', { name: 'Make a report' })
      const preview = dialog.getByRole('region', { name: 'Report file' })
      const save = dialog.getByRole('button', { name: 'Save the file' })
      await expect(preview).toContainText('Trips: 0')
      await expect(save).toBeInViewport({ ratio: 1 })
      await expect(
        dialog.getByRole('button', { name: 'Close' }),
      ).toBeInViewport({ ratio: 1 })
      await picture('report')
      const note = dialog.getByLabel('What happened?')
      await note.fill('The map stayed blank.')
      await expect(preview).toContainText('The map stayed blank.')
      await preview.evaluate((el) => el.scrollIntoView({ block: 'end' }))
      await picture('report-end')
      expect(
        await dialog
          .locator('.paper-body')
          .evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true)
      const download = page.waitForEvent('download')
      const shown = await preview.textContent()
      await save.click()
      const file = await download
      expect(file.suggestedFilename()).toBe('tabiki-report.txt')
      expect(await readFile(await file.path(), 'utf8')).toBe(shown)
    })
  }
}
