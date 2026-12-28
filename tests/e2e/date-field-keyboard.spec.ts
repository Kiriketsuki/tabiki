import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  importSample,
  openTripForm,
  stubNetwork,
} from '@test/helpers/real-database'

// Issue 142: the dates of a trip with a keyboard, in the real form. The sample
// trip goes from 2027-05-10 to 2027-05-16.

const SIZES = [
  { width: 390, height: 664 },
  { width: 320, height: 568 },
]

for (const viewport of SIZES) {
  test.describe(`Dates with a keyboard at ${viewport.width} by ${viewport.height}`, () => {
    test.use({ viewport, hasTouch: true })
    test.describe.configure({ timeout: 60_000 })

    let dialog: Locator
    let start: Locator
    let end: Locator
    let save: Locator

    test.beforeEach(async ({ page }) => {
      await stubNetwork(page)
      await importSample(page)
      dialog = await openTripForm(page)
      start = dialog.getByRole('textbox', { name: 'Start', exact: true })
      end = dialog.getByRole('textbox', { name: 'End', exact: true })
      save = dialog.getByRole('button', { name: 'Save', exact: true })
    })

    /** A finger at one size and a mouse at the other. */
    const press = (button: Locator) =>
      viewport.width === 390 ? button.tap() : button.click()

    const expectDates = async (page: Page, range: string) => {
      // The save writes the real database, and that can take a moment.
      await expect(dialog).toHaveCount(0, { timeout: 15_000 })
      await expect(page.locator('.trip-detail__banner-range')).toHaveText(range)
    }

    test('a date shows in words until the field gets the focus', async () => {
      const words = dialog.getByText('Sun 16 May 2027', { exact: true })
      await expect(words).toBeVisible()
      await expect(end).toHaveValue('2027-05-16')

      await end.focus()
      await expect(words).toBeHidden()
      await end.press('Escape')
      await dialog.getByRole('textbox', { name: 'Name' }).focus()
      await expect(words).toBeVisible()
    })

    for (const [text, reason] of [
      ['2027-02-30', 'Tabiki cannot read this date.'],
      ['2027-05-09', 'This date is too early.'],
    ]) {
      test(`a direct click on Save with the end ${text} says what is wrong`, async ({
        page,
      }) => {
        await end.fill(text)
        await press(save)

        const alert = dialog.getByRole('alert')
        await expect(alert).toContainText(reason)
        await expect(alert).toContainText(
          'The first date that works is 2027-05-10.',
        )
        await expect(end).toHaveAttribute('aria-invalid', 'true')
        await expect(end).toHaveAccessibleDescription(await alert.innerText())
        await expect(end).toHaveValue(text)
        await expect(end).toBeFocused()

        await end.fill('2027-05-18')
        await press(save)
        await expectDates(page, '10 to 18 May 2027 · 9 days')
      })
    }

    test('an answer about one move never counts for another move', async ({
      page,
    }) => {
      const setDate = async (field: Locator, date: string) => {
        await field.fill(date)
        await field.press('Enter')
      }
      const answer = dialog.getByRole('radio', {
        name: 'Move all stops with the trip',
      })
      await setDate(end, '2027-05-23')
      await setDate(start, '2027-05-17')
      await answer.check()
      // The dates go back, and the question goes away.
      await setDate(start, '2027-05-10')
      await setDate(end, '2027-05-16')
      await expect(answer).toHaveCount(0)

      // The save itself reads the new start and must ask about the new move.
      await setDate(end, '2027-05-27')
      await start.fill('2027-05-21')
      await press(save)
      await expect(dialog).toContainText('Your trip moves 11 days later.')
      await expect(dialog.getByRole('alert')).toContainText(
        'Choose what happens with your stops.',
      )
      await expect(answer).not.toBeChecked()
      await answer.check()
      await press(save)
      await expectDates(page, '21 to 27 May 2027 · 7 days')
    })

    test('the calendar of the end follows a start that is still typed', async () => {
      await start.fill('2028-05-10')
      await end.tap()
      const calendar = dialog.getByTestId('date-field-panel')
      await expect(calendar).toContainText('May 2028')
      await expect(calendar.locator('[data-iso="2028-05-10"]')).toBeEnabled()
    })

    test('a relative date that is too far away says what is wrong', async ({
      page,
    }) => {
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      await end.fill('+123456789d')
      await press(save)
      await expect(dialog.getByRole('alert')).toContainText(
        'Tabiki cannot read this date.',
      )
      await expect(end).toHaveValue('+123456789d')
      await expect(end).toHaveAttribute('aria-invalid', 'true')
      await expect(end).toBeFocused()
      expect(errors).toEqual([])
    })

    test('Escape closes only the calendar', async () => {
      const name = dialog.getByLabel('Name', { exact: true })
      await name.fill('New name')
      await dialog
        .getByRole('button', { name: 'Open the calendar for End' })
        .click()
      const calendar = dialog.getByTestId('date-field-panel')
      await expect(calendar).toBeVisible()

      await dialog.page().keyboard.press('Escape')
      await expect(calendar).toHaveCount(0)
      await expect(end).toBeFocused()
      await expect(name).toHaveValue('New name')

      // Nobody saved the new name yet, so the next Escape asks first.
      await dialog.page().keyboard.press('Escape')
      const question = dialog.getByRole('group', {
        name: 'Leave without saving?',
      })
      await expect(question).toBeVisible()
      await expect(name).toHaveValue('New name')
      await question.getByRole('button', { name: 'Leave', exact: true }).click()
      await expect(dialog).toHaveCount(0)
    })

    test('the first click on Save uses a valid correction', async ({
      page,
    }) => {
      await end.tap()
      await dialog.locator('[data-iso="2027-05-15"]').tap()
      await start.tap()
      await dialog.locator('[data-iso="2027-05-16"]').tap()
      // The trip keeps its length, so nobody sees a fault here.
      await expect(end).toHaveValue('2027-05-21')
      await expect(dialog.getByRole('alert')).toHaveCount(0)
      await end.fill('2027-05-18')
      await press(save)
      await expectDates(page, '16 to 18 May 2027 · 3 days')
    })

    test('the arrow keys choose a day, and Tab stops at one day', async ({
      page,
    }) => {
      await start.focus()
      const chosen = dialog.getByRole('button', {
        name: 'Monday, 10 May 2027',
        pressed: true,
      })
      await expect(chosen).toHaveCount(1)

      let presses = 0
      while (
        presses < 10 &&
        !(await end.evaluate((node) => node === document.activeElement))
      ) {
        await page.keyboard.press('Tab')
        presses += 1
      }
      expect(presses).toBeLessThanOrEqual(6)

      // A new month removes the day that has the focus.
      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('PageDown')
      await expect(dialog.locator('[data-iso="2027-06-16"]')).toBeFocused()
      await page.keyboard.press('PageUp')
      await expect(dialog.locator('[data-iso="2027-05-16"]')).toBeFocused()
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('Enter')
      await expect(end).toHaveValue('2027-05-18')
      await press(save)
      await expectDates(page, '10 to 18 May 2027 · 9 days')
    })
  })
}
