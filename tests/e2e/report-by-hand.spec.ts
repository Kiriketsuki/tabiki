import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { failFrame } from '@test/helpers/fail-frame'
import { importSample, stubNetwork } from '@test/helpers/real-database'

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

async function failRestore(page: Page) {
  await page.getByLabel('Choose a backup').setInputFiles({
    name: 'Quillwhistle.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from('Cobalttrumpet'),
  })
  await expect(
    page.getByText(/Tabiki cannot read this file as a backup/),
  ).toBeVisible()
}

test('a failed restore names the line of the build and leaves out the file', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await settings(page)
  await failRestore(page)
  await page.getByRole('button', { name: 'Make a report' }).click()
  const preview = page.getByRole('region', { name: 'Report file' })
  await expect(preview).toContainText(
    /UTC · Backup failed to open\s+[\w.-]+\.js line \d+/,
  )
  await expect(preview).not.toContainText(/Quillwhistle|Cobalttrumpet/)
  await page.getByLabel('What happened?').fill('a'.repeat(500))
  await expect(preview).toContainText('a'.repeat(500))
  expect(
    await page
      .locator('dialog .paper-body')
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true)
})

test('a phone with no space left for the list still gives a report', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const write = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === 'tabiki:report') {
        throw new DOMException('Quillwhistle', 'QuotaExceededError')
      }
      write.call(this, key, value)
    }
  })
  await settings(page)
  await failRestore(page)
  await page.getByRole('button', { name: 'Make a report' }).click()
  const preview = page.getByRole('region', { name: 'Report file' })
  await expect(preview).toContainText('The list of faults is not available.')
  await expect(preview).not.toContainText(/Quillwhistle|Cobalttrumpet/)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save the file' }).click()
  expect(await readFile(await (await download).path(), 'utf8')).toBe(
    await preview.textContent(),
  )
})

test.describe('without the frame of the app', () => {
  test.use({ serviceWorkers: 'block' })

  test('read and save a report when the page cannot open', async ({
    page,
    browserName,
    context,
  }) => {
    await stubNetwork(page)
    await importSample(page)
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'canShare', { value: () => false }),
    )
    await failFrame(page)
    await page.goto('/settings')
    await expect(
      page.getByRole('heading', {
        name: 'Tabiki could not open this page.',
      }),
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Back up everything' }),
    ).toBeVisible()
    const open = page.getByRole('button', { name: 'Make a report' })
    await expect(open).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await context.setOffline(true)
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 664 })
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme })
        await expect(page.locator('html')).toHaveAttribute(
          'data-theme',
          colorScheme,
        )
        await expect(open).toBeInViewport({ ratio: 1 })
        await page.screenshot({
          path: `pictures/broken-${browserName}-${width}-${colorScheme}.png`,
        })
      }
    }
    await open.click()
    const preview = page.getByRole('region', { name: 'Report file' })
    await expect(preview).toContainText('Stops: 40')
    await expect(preview).toContainText(
      /UTC · Page failed to open\s+[\w.-]+\.js line \d+/,
    )
    await expect(preview).not.toContainText(
      /Sample frame error|2098-01|Portugal|Lisbon|EXAMPLE1/,
    )
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Save the file' }).click()
    const file = await download
    expect(await readFile(await file.path(), 'utf8')).toBe(
      await preview.textContent(),
    )
  })
})

test('only a tap shares the file in the preview and a cancelled share saves nothing', async ({
  page,
  context,
  browserName,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const shared: { name: string; type: string; text: string }[] = []
  const downloads: string[] = []
  page.on('download', (file) => downloads.push(file.suggestedFilename()))
  await page.exposeFunction('receiveReport', (data: (typeof shared)[number]) =>
    shared.push(data),
  )
  await page.addInitScript(() => {
    Object.defineProperties(navigator, {
      canShare: {
        value: (data: ShareData) =>
          data.files?.length === 1 && data.files[0].type === 'text/plain',
      },
      share: {
        value: async (data: ShareData) => {
          const [file] = data.files!
          const receive = Reflect.get(window, 'receiveReport')
          await receive({
            name: file.name,
            type: file.type,
            text: await file.text(),
          })
          throw new DOMException('Cancel', 'AbortError')
        },
      },
    })
  })
  await stubNetwork(page)
  await importSample(page, (_, text) =>
    text.replaceAll('Portugal Sample', 'Quillwhistle'),
  )
  await page.goto('/settings')
  const open = page.getByRole('button', { name: 'Make a report' })
  await expect(open).toBeVisible()
  await context.setOffline(true)
  await open.click()
  const file = page.getByRole('region', { name: 'Report file' })
  await expect(file).toContainText('Stops: 40')
  await expect(file).toContainText(/Version: .+/)
  await expect(file).toContainText(/Starts: [\d.]+ s/)
  await expect(file).not.toContainText(
    /Quillwhistle|Lisbon|Portugal|EXAMPLE1|2027-05-10/,
  )
  const note = page.getByLabel('What happened?')
  await note.fill('The map stayed blank.')
  const share = page.getByRole('button', { name: 'Share the report' })
  await expect(share).toBeEnabled()
  await page.evaluate(() => document.fonts.ready)
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    await expect(page.locator('html')).toHaveAttribute(
      'data-theme',
      colorScheme,
    )
    await page.screenshot({
      path: `pictures/share-${browserName}-390-${colorScheme}.png`,
    })
  }
  expect(shared).toEqual([])
  const text = await file.textContent()
  await share.click()
  await expect.poll(() => shared.length).toBe(1)
  await expect(share).toBeEnabled()
  expect(shared).toEqual([
    { name: 'tabiki-report.txt', type: 'text/plain', text },
  ])
  expect(downloads).toEqual([])
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await open.click()
  await expect(note).toHaveValue('')
})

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
