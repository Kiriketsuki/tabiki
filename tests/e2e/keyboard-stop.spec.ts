/**
 * Issue 188: a person opens and closes a stop with the keyboard only.
 */
import { test, expect, type Locator, type Page } from '@playwright/test'
import {
  importSample,
  stubNetwork,
  zipSample,
} from '@test/helpers/real-database'

test.use({ viewport: { width: 390, height: 664 }, serviceWorkers: 'block' })

/** Each control on the way draws its own line, or the browser has the focus. */
const showsFocus = (page: Page) =>
  page.evaluate(() => {
    const active = document.activeElement
    if (!active || active === document.body) return true
    const { outlineStyle, outlineWidth } = getComputedStyle(active)
    return outlineStyle !== 'none' && parseFloat(outlineWidth) >= 2
  })

/** Tabs until the control has the focus, as a person without a mouse does. */
async function tabTo(page: Page, control: Locator): Promise<void> {
  await control.waitFor()
  for (let presses = 0; presses < 60; presses++) {
    if (await control.evaluate((el) => el === document.activeElement)) return
    expect(await showsFocus(page)).toBe(true)
    await page.keyboard.press('Tab')
  }
  throw new Error('Tab never reached the control')
}

const holdsFocus = (dialog: Locator) =>
  dialog.evaluate((el) => el.contains(document.activeElement))

test('a stop opens, keeps the focus and closes with the keyboard', async ({
  page,
}) => {
  await stubNetwork(page)
  await importSample(page)
  await tabTo(page, page.getByRole('button', { name: 'Open all days' }))
  await page.keyboard.press('Enter')
  const row = page.getByRole('button', { name: /Arrive in Lisbon on EX101/ })
  await tabTo(page, row)
  await page.keyboard.press('Enter')

  const dialog = page.getByRole('dialog', {
    name: 'Arrive in Lisbon on EX101',
  })
  await expect(dialog).toBeVisible()
  for (let presses = 0; presses < 12; presses++) {
    await page.keyboard.press('Tab')
    expect(await holdsFocus(dialog)).toBe(true)
  }

  await tabTo(page, dialog.getByRole('button', { name: 'Edit', exact: true }))
  await page.keyboard.press('Enter')
  const editor = page.getByRole('dialog', { name: 'Edit stop' })
  await expect(editor).toBeVisible()
  await expect(editor.getByLabel('Name', { exact: true })).toBeFocused()
  await expect(
    editor.getByRole('button', { name: 'Edit', exact: true }),
  ).toHaveCount(0)

  // Escape leaves the editor, and then the window.
  await page.keyboard.press('Escape')
  await expect(dialog).toBeVisible()
  // The editor fades out, and it has a "Cancel" too.
  await expect(dialog.getByLabel('Day', { exact: true })).toHaveCount(0)
  await tabTo(page, dialog.getByRole('button', { name: 'Delete' }))
  await page.keyboard.press('Enter')
  const keep = dialog.getByRole('button', { name: 'Keep stop' })
  await expect(keep).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog.getByRole('button', { name: 'Delete' })).toBeFocused()
  // Escape gives the safe answer too, and the window stays.
  await page.keyboard.press('Enter')
  await expect(keep).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(keep).toHaveCount(0)
  await expect(dialog.getByRole('button', { name: 'Delete' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(row).toBeFocused()
})

test('a trip file goes in and a stop changes with the keyboard', async ({
  page,
}) => {
  await stubNetwork(page)
  await page.goto('/import')
  const chooser = page.waitForEvent('filechooser')
  await tabTo(page, page.getByRole('button', { name: /choose|browse|zip/i }))
  await page.keyboard.press('Enter')
  await (
    await chooser
  ).setFiles({
    name: 'portugal-sample.zip',
    mimeType: 'application/zip',
    buffer: zipSample((_name, text) => text),
  })
  const start = page.getByRole('button', { name: 'Import', exact: true })
  await tabTo(page, start)
  await page.keyboard.press('Enter')
  await page.waitForURL(/\/trips\/portugal/)

  await tabTo(page, page.getByRole('button', { name: 'Open all days' }))
  await page.keyboard.press('Enter')
  const row = page.getByRole('button', { name: /Arrive in Lisbon on EX101/ })
  await tabTo(page, row)
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog')
  await tabTo(page, dialog.getByRole('button', { name: 'Edit', exact: true }))
  await page.keyboard.press('Enter')
  const name = page.getByLabel('Name', { exact: true })
  await tabTo(page, name)
  await page.keyboard.press('End')
  await page.keyboard.type(' early')
  await tabTo(page, page.getByRole('button', { name: 'Save', exact: true }))
  await page.keyboard.press('Enter')

  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: /Arrive in Lisbon on EX101 early/ }),
  ).toBeVisible()
})
