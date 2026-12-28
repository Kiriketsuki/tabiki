import { timeFields } from '@test/helpers/time-field'
import type { Locator, Page } from '@playwright/test'
import { test, expect } from './fixtures'

const TRIP_URL = '/trips/japan-2026'

async function gotoTrip(page: Page): Promise<void> {
  await page.goto(TRIP_URL)
  await page.getByRole('button', { name: 'Open all days' }).click()
  await expect(page.getByText('Lunch at Ichiran')).toBeVisible()
  await expect(page.getByText('Senso-ji Temple')).toBeVisible()
}

async function openItemCard(
  page: Page,
  itemName = 'Lunch at Ichiran',
): Promise<void> {
  await page.getByText(itemName, { exact: true }).click()
  await expect(page.getByRole('heading', { name: itemName })).toBeVisible()
}

async function openItemEditor(
  page: Page,
  itemName = 'Lunch at Ichiran',
): Promise<void> {
  await openItemCard(page, itemName)
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await expect(page.getByText('Edit stop', { exact: true })).toBeVisible()
}

function dayPicker(page: Page): Locator {
  return page.locator('select').first()
}

test.describe('Item CRUD', () => {
  test.beforeEach(async ({ seededPage }) => {
    await gotoTrip(seededPage)
  })

  test.describe('View item details', () => {
    test('opens the item card with its persisted details', async ({
      seededPage,
    }) => {
      await openItemCard(seededPage)

      await expect(seededPage.getByText('meal', { exact: true })).toBeVisible()
      await expect(
        seededPage.getByText('JPY 1,200', { exact: true }),
      ).toBeVisible()
    })

    test('closes the item card from its backdrop', async ({ seededPage }) => {
      await openItemCard(seededPage)
      await seededPage.mouse.click(20, 20)

      await expect(
        seededPage.getByRole('heading', { name: 'Lunch at Ichiran' }),
      ).not.toBeVisible()
    })

    test('closes the item card with Escape', async ({ seededPage }) => {
      await openItemCard(seededPage)
      await seededPage.keyboard.press('Escape')

      await expect(
        seededPage.getByRole('heading', { name: 'Lunch at Ichiran' }),
      ).not.toBeVisible()
    })
  })

  test.describe('Edit an item', () => {
    test('opens a pre-populated editor with a clean form', async ({
      seededPage,
    }) => {
      await openItemEditor(seededPage)

      await expect(seededPage.getByPlaceholder('Name of the stop')).toHaveValue(
        'Lunch at Ichiran',
      )
      await expect(
        seededPage.getByRole('button', { name: 'Save', exact: true }),
      ).toBeDisabled()
    })

    test('enables Save after a valid change', async ({ seededPage }) => {
      await openItemEditor(seededPage)
      await seededPage
        .getByPlaceholder('Name of the stop')
        .fill('Ramen at Ichiran')

      await expect(
        seededPage.getByRole('button', { name: 'Save', exact: true }),
      ).toBeEnabled()
    })

    test('persists an edited name across reload', async ({ seededPage }) => {
      await openItemEditor(seededPage)
      await seededPage
        .getByPlaceholder('Name of the stop')
        .fill('Ramen at Ichiran')
      await seededPage
        .getByRole('button', { name: 'Save', exact: true })
        .click()

      await expect(seededPage.getByText('Ramen at Ichiran')).toBeVisible()
      await seededPage.reload()
      await seededPage.getByRole('button', { name: 'Open all days' }).click()
      await expect(seededPage.getByText('Ramen at Ichiran')).toBeVisible()
      await expect(seededPage.getByText('Lunch at Ichiran')).toHaveCount(0)
    })

    test('moves an item to a different day', async ({ seededPage }) => {
      await openItemEditor(seededPage)
      await dayPicker(seededPage).selectOption('day-2')
      await seededPage
        .getByRole('button', { name: 'Save', exact: true })
        .click()

      const day1 = seededPage.locator('[data-day-id="day-1"]')
      const day2 = seededPage.locator('[data-day-id="day-2"]')
      await expect(day1.getByText('Lunch at Ichiran')).toHaveCount(0)
      await expect(day2.getByText('Lunch at Ichiran')).toBeVisible()
    })

    test('asks for a name after a try to save', async ({ seededPage }) => {
      await openItemEditor(seededPage)
      const name = seededPage.getByPlaceholder('Name of the stop')
      await name.fill('')
      const fault = seededPage.getByText('Give the stop a name.')
      await expect(fault).toHaveCount(0)

      await seededPage
        .getByRole('button', { name: 'Save', exact: true })
        .click()
      await expect(fault).toBeVisible()
      await expect(name).toBeFocused()
    })

    test('rejects an end time before the start time', async ({
      seededPage,
    }) => {
      await openItemEditor(seededPage)
      const timeInputs = timeFields(seededPage)
      await timeInputs.nth(0).fill('14:00')
      await timeInputs.nth(1).fill('12:00')
      await seededPage
        .getByRole('button', { name: 'Save', exact: true })
        .click()

      await expect(
        seededPage.getByText('The end must be later than the start.'),
      ).toBeVisible()
      await expect(timeInputs.nth(1)).toBeFocused()
    })
  })

  test.describe('Create from a day card', () => {
    test('opens the editor with the source day selected', async ({
      seededPage,
    }) => {
      await seededPage.getByRole('button', { name: 'Add stop' }).first().click()

      await expect(
        seededPage.getByText('New stop', { exact: true }),
      ).toBeVisible()
      await expect(dayPicker(seededPage)).toHaveValue('day-1')
    })

    test('creates an item and persists it across reload', async ({
      seededPage,
    }) => {
      await seededPage.getByRole('button', { name: 'Add stop' }).first().click()
      await seededPage
        .getByPlaceholder('Name of the stop')
        .fill('Dinner at Gonpachi')
      await seededPage
        .getByRole('button', { name: 'meal', exact: true })
        .click()
      await seededPage
        .getByRole('button', { name: 'Save', exact: true })
        .click()

      await expect(seededPage.getByText('Dinner at Gonpachi')).toBeVisible()
      await seededPage.reload()
      await seededPage.getByRole('button', { name: 'Open all days' }).click()
      await expect(seededPage.getByText('Dinner at Gonpachi')).toBeVisible()
    })

    test('copies a destination pin into the location field', async ({
      seededPage,
    }) => {
      await seededPage.getByRole('button', { name: 'Add stop' }).first().click()
      await seededPage.getByPlaceholder('Name of the stop').fill('Tokyo walk')
      await seededPage.getByText('More', { exact: true }).click()
      await seededPage
        .getByTestId('destination-picker')
        .selectOption('destination-tokyo')

      await expect(seededPage.getByTestId('location-input')).toHaveValue(
        'Tokyo',
      )
    })
  })

  test.describe('Delete with confirmation', () => {
    test('can cancel deletion', async ({ seededPage }) => {
      await openItemCard(seededPage, 'Senso-ji Temple')
      await seededPage
        .getByRole('button', { name: 'Delete', exact: true })
        .click()
      await expect(seededPage.getByText('Delete this stop?')).toBeVisible()

      await seededPage
        .getByRole('button', { name: 'Keep stop', exact: true })
        .click()
      await expect(
        seededPage.getByRole('button', { name: 'Edit', exact: true }),
      ).toBeVisible()
      await expect(seededPage.getByText('Delete this stop?')).toHaveCount(0)
    })

    test('deletes an item and keeps it deleted after reload', async ({
      seededPage,
    }) => {
      await openItemCard(seededPage, 'Senso-ji Temple')
      await seededPage
        .getByRole('button', { name: 'Delete', exact: true })
        .click()
      await seededPage
        .getByRole('button', { name: 'Delete stop', exact: true })
        .click()

      await expect(seededPage.getByText('Senso-ji Temple')).toHaveCount(0)
      await seededPage.reload()
      await seededPage.getByRole('button', { name: 'Open all days' }).click()
      await expect(seededPage.getByText('Senso-ji Temple')).toHaveCount(0)
    })
  })

  test.describe('Discard unsaved changes', () => {
    test('keeps changes when discard is cancelled', async ({ seededPage }) => {
      await openItemEditor(seededPage)
      await seededPage
        .getByPlaceholder('Name of the stop')
        .fill('Modified Name')
      await seededPage
        .getByRole('button', { name: 'Cancel', exact: true })
        .click()
      const question = seededPage.getByRole('group', {
        name: 'Leave without saving?',
      })
      await expect(question).toBeVisible()

      await question.getByRole('button', { name: 'Keep writing' }).click()
      await expect(seededPage.getByPlaceholder('Name of the stop')).toHaveValue(
        'Modified Name',
      )
    })

    test('returns to the original card when changes are discarded', async ({
      seededPage,
    }) => {
      await openItemEditor(seededPage)
      await seededPage
        .getByPlaceholder('Name of the stop')
        .fill('Modified Name')
      await seededPage
        .getByRole('button', { name: 'Cancel', exact: true })
        .click()
      await seededPage
        .getByRole('button', { name: 'Leave', exact: true })
        .click()

      await expect(
        seededPage.getByRole('heading', { name: 'Lunch at Ichiran' }),
      ).toBeVisible()
      await expect(seededPage.getByText('Modified Name')).toHaveCount(0)
    })
  })
})
