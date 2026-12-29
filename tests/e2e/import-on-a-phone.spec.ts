/**
 * Issue 162: a person on a phone has a file, so the import starts with the file.
 * These tests use the real database. They must not set window.__e2e_db__.
 */
import { devices, expect, test, type Page } from '@playwright/test'
import { stubNetwork, zipSample } from '../helpers/real-database'
import { isMobile } from '@test/helpers/is-mobile'

const SIZES = [
  { width: 390, height: 664 },
  { width: 320, height: 568 },
]
const tabNames = (page: Page) =>
  page.getByRole('group', { name: 'Where the trip comes from' })
const importButton = (page: Page) =>
  page.getByRole('button', { name: 'Import', exact: true })

function chooseFile(page: Page, name: string, buffer: Buffer): Promise<void> {
  return page
    .locator('input[type=file]')
    .setInputFiles({ name, mimeType: 'application/zip', buffer })
}

const sample = (): Buffer => zipSample((_name, text) => text)

for (const viewport of SIZES) {
  test.describe(`Import at ${viewport.width} by ${viewport.height}`, () => {
    test.use({
      viewport,
      hasTouch: true,
      isMobile,
      userAgent: devices['Pixel 7'].userAgent,
    })
    test.beforeEach(({ page }) => stubNetwork(page))

    test('imports a file from the plus button with four taps', async ({
      page,
    }) => {
      await page.goto('/')
      await page.getByRole('button', { name: 'New trip or import' }).tap()
      await page.getByRole('button', { name: 'Import a trip' }).tap()

      await expect(page.locator('input[type=file]')).toHaveAttribute(
        'accept',
        '.trkip,.trkip.md,.zip',
      )
      const picker = page.getByRole('button', { name: /Choose a file/ })
      const chooser = page.waitForEvent('filechooser')
      await picker.tap()
      await (
        await chooser
      ).setFiles({
        name: 'portugal-sample.zip',
        mimeType: 'application/zip',
        buffer: sample(),
      })

      await importButton(page).tap()
      await expect(page).toHaveURL(/\/trips\/portugal-sample/)
    })

    test('keeps the button "Import" in view above a long trip', async ({
      page,
    }) => {
      await page.goto('/import')
      await chooseFile(page, 'trip.zip', sample())
      const days = page.getByRole('button', { name: /^Open / })
      await expect(days).toHaveCount(7)

      const content = page.locator('.app-shell__content')
      for (const part of [0, 0.5, 1]) {
        await content.evaluate((element, share) => {
          element.scrollTop = element.scrollHeight * share
        }, part)
        await expect(importButton(page)).toBeInViewport({ ratio: 1 })
      }
    })

    test('stays on the first step after a wrong file, and takes the next one', async ({
      page,
    }) => {
      await page.goto('/import')
      await chooseFile(page, 'photo.png', Buffer.from('x'))
      await expect(page.getByRole('alert')).toContainText(
        'Tabiki cannot read this kind of file.',
      )

      await chooseFile(page, 'empty.zip', Buffer.from('no zip'))
      await expect(page.getByRole('alert')).toContainText(
        'The ZIP file is damaged.',
      )

      await chooseFile(
        page,
        'trip.zip',
        zipSample((_name, text) => text.replace(/^name: /m, 'name: a: ')),
      )
      await expect(page.getByRole('alert')).toContainText(
        'Tabiki cannot read line',
      )
      await expect(importButton(page)).toHaveCount(0)

      await chooseFile(page, 'trip.zip', sample())
      await expect(importButton(page)).toBeVisible()
      await expect(page.getByRole('alert')).toHaveCount(0)
    })

    test('"Back" goes to the file, and the same file works again', async ({
      page,
    }) => {
      await page.goto('/import')
      await chooseFile(page, 'trip.zip', sample())
      await page.getByRole('button', { name: 'Back' }).tap()
      await expect(
        page.getByRole('button', { name: /Choose a file/ }),
      ).toBeVisible()

      await chooseFile(page, 'trip.zip', sample())
      await expect(importButton(page)).toBeVisible()
    })

    test('does not offer a folder, because a finger cannot drop one', async ({
      page,
    }) => {
      await page.goto('/import')
      await expect(tabNames(page).getByRole('button')).toHaveText([
        'File',
        'Text',
        'New',
      ])
    })
  })
}

test.describe('The trip file list in an iPhone browser', () => {
  test.use({
    viewport: SIZES[0],
    hasTouch: true,
    isMobile,
    userAgent: devices['iPhone 14'].userAgent,
  })

  test('asks for documents and refuses a photo before showing a trip', async ({
    page,
    browserName,
  }) => {
    await stubNetwork(page)
    await page.goto('/import')
    const input = page.locator('input[type=file]')
    await expect(input).toHaveAttribute(
      'accept',
      '.trkip,.trkip.md,.zip,application/octet-stream',
    )
    const button = page.getByRole('button', { name: 'Choose a file' })
    const chooser = page.waitForEvent('filechooser')
    await button.tap()
    await (
      await chooser
    ).setFiles({
      name: 'photo.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from('x'),
    })
    await expect(page.getByRole('alert')).toContainText(
      'Tabiki cannot read this kind of file.',
    )
    await expect(importButton(page)).toHaveCount(0)
    await expect(button).toBeEnabled()
    await page.screenshot({ path: `pictures/phone-file-${browserName}.png` })

    const next = page.waitForEvent('filechooser')
    await button.tap()
    await (await next).setFiles('tests/fixtures/portugal-sample/trip.trkip')
    await expect(
      page.getByRole('heading', { name: 'Portugal Sample' }),
    ).toBeVisible()
    await expect(importButton(page)).toBeEnabled()
    await page.screenshot({ path: `pictures/phone-preview-${browserName}.png` })
  })
})

test.describe('A computer with a mouse', () => {
  test.use({ hasTouch: false })
  test('offers all four ways', async ({ page }) => {
    await stubNetwork(page)
    await page.goto('/import')
    await expect(tabNames(page).getByRole('button')).toHaveText([
      'File',
      'Text',
      'Folder',
      'New',
    ])

    // "Back" returns to the way that the person used.
    await page.getByRole('button', { name: 'Text', exact: true }).click()
    await page
      .getByRole('textbox')
      .fill(
        "---\ntype: trip\nformat_version: '1.0'\nname: Sample\nslug: sample\nstart_date: '2027-05-10'\nend_date: '2027-05-11'\nhome_currency: EUR\ndestinations: []\n---\n",
      )
    await page.getByRole('button', { name: 'Next' }).click()
    await page.getByRole('button', { name: 'Back' }).click()
    await expect(page.getByRole('textbox')).toBeVisible()
  })
})
