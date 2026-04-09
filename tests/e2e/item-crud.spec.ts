import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const TRIP_URL = '/trips/japan-2026'

/**
 * Navigate to the seeded trip and wait for the item list to be ready.
 * Both items from the Background seed must be visible before tests proceed.
 */
async function gotoTrip(page: Page) {
  await page.goto(TRIP_URL)
  // Day cards start collapsed — expand all before asserting item visibility
  await page.getByRole('button', { name: 'Expand all' }).click()
  await expect(page.getByText('Lunch at Ichiran')).toBeVisible()
  await expect(page.getByText('Senso-ji Temple')).toBeVisible()
}

// ---------------------------------------------------------------------------
// Test suite
// ---------------------------------------------------------------------------

test.describe('Item CRUD', () => {
  // ── 1. View item details ─────────────────────────────────────────────────

  test.describe('View item details', () => {
    test('opens modal card on item row click showing name, type, time, and cost', async ({
      seededPage,
    }) => {
      await gotoTrip(seededPage)

      await seededPage.getByText('Lunch at Ichiran').click()

      // Modal card should be visible
      await expect(seededPage.getByRole('heading', { name: 'Lunch at Ichiran' })).toBeVisible()
      // Type badge
      await expect(seededPage.getByText('meal')).toBeVisible()
      // Cost
      await expect(seededPage.getByText('1200 JPY')).toBeVisible()
    })

    test('closes modal card when backdrop is clicked', async ({ seededPage }) => {
      await gotoTrip(seededPage)
      await seededPage.getByText('Lunch at Ichiran').click()
      await expect(seededPage.getByRole('heading', { name: 'Lunch at Ichiran' })).toBeVisible()

      // Click the top-left corner of the viewport — always outside the centered panel
      await seededPage.mouse.click(20, 20)

      await expect(
        seededPage.getByRole('heading', { name: 'Lunch at Ichiran' }),
      ).not.toBeVisible()
    })

    test('closes modal card when Escape key is pressed', async ({ seededPage }) => {
      await gotoTrip(seededPage)
      await seededPage.getByText('Lunch at Ichiran').click()
      await expect(seededPage.getByRole('heading', { name: 'Lunch at Ichiran' })).toBeVisible()

      await seededPage.keyboard.press('Escape')

      await expect(
        seededPage.getByRole('heading', { name: 'Lunch at Ichiran' }),
      ).not.toBeVisible()
    })
  })

  // ── 2. Edit an item ──────────────────────────────────────────────────────

  test.describe('Edit an item', () => {
    test('opens full editor from modal card with pre-populated fields', async ({
      seededPage,
    }) => {
      await gotoTrip(seededPage)
      await seededPage.getByText('Lunch at Ichiran').click()
      await seededPage.getByRole('button', { name: 'Edit' }).click()

      await expect(seededPage.getByText('Edit Item')).toBeVisible()
      await expect(seededPage.getByPlaceholder('Item name')).toHaveValue('Lunch at Ichiran')
    })

    test('Save button is disabled when the editor first opens (form is clean)', async ({
      seededPage,
    }) => {
      await gotoTrip(seededPage)
      await seededPage.getByText('Lunch at Ichiran').click()
      await seededPage.getByRole('button', { name: 'Edit' }).click()

      await expect(seededPage.getByRole('button', { name: 'Save' })).toBeDisabled()
    })

    test('Save button enables after the name field is changed', async ({ seededPage }) => {
      await gotoTrip(seededPage)
      await seededPage.getByText('Lunch at Ichiran').click()
      await seededPage.getByRole('button', { name: 'Edit' }).click()

      await seededPage.getByPlaceholder('Item name').fill('Ramen at Ichiran')

      await expect(seededPage.getByRole('button', { name: 'Save' })).toBeEnabled()
    })

    test('saves edited name and shows updated name in the day list', async ({ seededPage }) => {
      await gotoTrip(seededPage)
      await seededPage.getByText('Lunch at Ichiran').click()
      await seededPage.getByRole('button', { name: 'Edit' }).click()

      await seededPage.getByPlaceholder('Item name').fill('Ramen at Ichiran')
      await seededPage.getByRole('button', { name: 'Save' }).click()

      // Editor closes; updated name visible in list
      await expect(seededPage.getByText('Ramen at Ichiran')).toBeVisible()
      await expect(seededPage.getByText('Lunch at Ichiran')).not.toBeVisible()
    })

    test('moves an item to a different day and shows it in the destination day list', async ({
      seededPage,
    }) => {
      await gotoTrip(seededPage)
      await seededPage.getByText('Lunch at Ichiran').click()
      await seededPage.getByRole('button', { name: 'Edit' }).click()

      await seededPage.locator('select').selectOption('day-2')
      await seededPage.getByRole('button', { name: 'Save' }).click()

      const day1Card = seededPage.locator('div.rounded-xl.border').filter({ hasText: 'Day 1' })
      const day2Card = seededPage.locator('div.rounded-xl.border').filter({ hasText: 'Day 2' })

      await expect(day1Card.getByText('Lunch at Ichiran')).not.toBeVisible()
      await expect(day2Card.getByText('Lunch at Ichiran')).toBeVisible()
    })
  })

  // ── 3. Validation ────────────────────────────────────────────────────────

  test.describe('Validation', () => {
    test('Save is disabled when name is cleared', async ({ seededPage }) => {
      await gotoTrip(seededPage)
      await seededPage.getByText('Lunch at Ichiran').click()
      await seededPage.getByRole('button', { name: 'Edit' }).click()

      await seededPage.getByPlaceholder('Item name').fill('')

      await expect(seededPage.getByRole('button', { name: 'Save' })).toBeDisabled()
    })

    test('shows validation error and disables Save when time_end is before time_start', async ({
      seededPage,
    }) => {
      await gotoTrip(seededPage)
      await seededPage.getByText('Lunch at Ichiran').click()
      await seededPage.getByRole('button', { name: 'Edit' }).click()

      const timeInputs = seededPage.locator('input[type="time"]')
      await timeInputs.nth(0).fill('14:00')
      await timeInputs.nth(1).fill('12:00')

      await expect(seededPage.getByText('End time must be after start time')).toBeVisible()
      await expect(seededPage.getByRole('button', { name: 'Save' })).toBeDisabled()
    })
  })

  // ── 4. Create from day card ──────────────────────────────────────────────

  test.describe('Create from day card', () => {
    test('opens create editor with day pre-filled', async ({ seededPage }) => {
      await gotoTrip(seededPage)

      // The first "Add item" button is the day card's "+" button
      await seededPage.getByRole('button', { name: 'Add item' }).first().click()

      await expect(seededPage.getByText('New Item')).toBeVisible()
      // Day selector should have Day 1 pre-selected
      await expect(seededPage.locator('select')).toHaveValue('day-1')
    })

    test('creates a new item and shows it in the day list', async ({ seededPage }) => {
      await gotoTrip(seededPage)
      await seededPage.getByRole('button', { name: 'Add item' }).first().click()

      await seededPage.getByPlaceholder('Item name').fill('Dinner at Gonpachi')
      // Select 'meal' type (default is 'activity'; click 'meal' pill)
      await seededPage.getByRole('button', { name: 'meal' }).click()
      await seededPage.getByRole('button', { name: 'Save' }).click()

      await expect(seededPage.getByText('Dinner at Gonpachi')).toBeVisible()
    })
  })

  // ── 5. Create from global FAB ────────────────────────────────────────────

  test.describe('Create from global FAB', () => {
    test('opens create editor with empty day selector', async ({ seededPage }) => {
      await gotoTrip(seededPage)

      // The global FAB is the last "Add item" button (fixed, rendered after DayList)
      await seededPage.getByRole('button', { name: 'Add item' }).last().click()

      await expect(seededPage.getByText('New Item')).toBeVisible()
      // Day selector should be empty (no pre-fill from FAB)
      await expect(seededPage.locator('select')).toHaveValue('')
    })

    test('Save is disabled until a day is selected and name is entered', async ({
      seededPage,
    }) => {
      await gotoTrip(seededPage)
      await seededPage.getByRole('button', { name: 'Add item' }).last().click()

      await seededPage.getByPlaceholder('Item name').fill('New Activity')

      // No day selected → Save disabled
      await expect(seededPage.getByRole('button', { name: 'Save' })).toBeDisabled()

      await seededPage.locator('select').selectOption('day-1')

      // Day + name → Save enabled
      await expect(seededPage.getByRole('button', { name: 'Save' })).toBeEnabled()
    })

    test('creates an item in the selected day after saving', async ({ seededPage }) => {
      await gotoTrip(seededPage)
      await seededPage.getByRole('button', { name: 'Add item' }).last().click()

      await seededPage.locator('select').selectOption('day-1')
      await seededPage.getByPlaceholder('Item name').fill('Tea Ceremony')
      await seededPage.getByRole('button', { name: 'Save' }).click()

      await expect(seededPage.getByText('Tea Ceremony')).toBeVisible()
    })
  })

  // ── 6. Delete with confirmation ──────────────────────────────────────────

  test.describe('Delete with confirmation', () => {
    test('Delete button shows inline Cancel and Confirm Delete', async ({ seededPage }) => {
      await gotoTrip(seededPage)
      await seededPage.getByText('Senso-ji Temple').click()
      await seededPage.getByRole('button', { name: 'Delete' }).click()

      await expect(seededPage.getByText('Delete this item?')).toBeVisible()
      await expect(seededPage.getByRole('button', { name: 'Cancel' })).toBeVisible()
      await expect(seededPage.getByRole('button', { name: 'Confirm Delete' })).toBeVisible()
    })

    test('Cancel returns card to its normal state', async ({ seededPage }) => {
      await gotoTrip(seededPage)
      await seededPage.getByText('Senso-ji Temple').click()
      await seededPage.getByRole('button', { name: 'Delete' }).click()
      await seededPage.getByRole('button', { name: 'Cancel' }).click()

      await expect(seededPage.getByRole('button', { name: 'Delete' })).toBeVisible()
      await expect(seededPage.getByRole('button', { name: 'Edit' })).toBeVisible()
      await expect(seededPage.getByText('Delete this item?')).not.toBeVisible()
    })

    test('Confirm Delete closes modal and removes item from the day list', async ({
      seededPage,
    }) => {
      await gotoTrip(seededPage)
      await seededPage.getByText('Senso-ji Temple').click()
      await seededPage.getByRole('button', { name: 'Delete' }).click()
      await seededPage.getByRole('button', { name: 'Confirm Delete' }).click()

      // Modal closes
      await expect(seededPage.getByText('Delete this item?')).not.toBeVisible()
      // Item removed from list
      await expect(seededPage.getByText('Senso-ji Temple')).not.toBeVisible()
    })
  })

  // ── 7. Discard unsaved changes ───────────────────────────────────────────

  test.describe('Discard unsaved changes', () => {
    test('shows Discard confirmation when back is clicked with unsaved changes', async ({
      seededPage,
    }) => {
      await gotoTrip(seededPage)
      await seededPage.getByText('Lunch at Ichiran').click()
      await seededPage.getByRole('button', { name: 'Edit' }).click()

      await seededPage.getByPlaceholder('Item name').fill('Modified Name')
      await seededPage.getByText('← Back').click()

      await expect(seededPage.getByText('Discard changes?')).toBeVisible()
    })

    test('Cancel discard keeps editor open with unsaved changes intact', async ({
      seededPage,
    }) => {
      await gotoTrip(seededPage)
      await seededPage.getByText('Lunch at Ichiran').click()
      await seededPage.getByRole('button', { name: 'Edit' }).click()

      await seededPage.getByPlaceholder('Item name').fill('Modified Name')
      await seededPage.getByText('← Back').click()
      // Cancel appears in the discard bar
      await seededPage.getByRole('button', { name: 'Cancel' }).click()

      // Editor is still open with the modified value
      await expect(seededPage.getByPlaceholder('Item name')).toHaveValue('Modified Name')
    })

    test('Discard closes editor and original name is shown in the card', async ({
      seededPage,
    }) => {
      await gotoTrip(seededPage)
      await seededPage.getByText('Lunch at Ichiran').click()
      await seededPage.getByRole('button', { name: 'Edit' }).click()

      await seededPage.getByPlaceholder('Item name').fill('Modified Name')
      await seededPage.getByText('← Back').click()
      await seededPage.getByRole('button', { name: 'Discard' }).click()

      // Returns to card state; original name visible, modified name gone
      await expect(seededPage.getByRole('heading', { name: 'Lunch at Ichiran' })).toBeVisible()
      await expect(seededPage.getByText('Modified Name')).not.toBeVisible()
    })
  })
})
