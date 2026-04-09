import type { Locator, Page } from '@playwright/test'
import { test, expect } from './fixtures'

const TRIP_URL = '/trips/japan-2026'

async function gotoListMode(page: Page) {
  await page.goto(TRIP_URL)
  await expect(page.getByRole('heading', { name: 'Japan 2026' })).toBeVisible()
  await page.locator('[data-view-mode="list"]').click()
  await expect(page.locator('[data-view-mode="list"][aria-pressed="true"]')).toBeVisible()
  await expect(page.locator('[data-map-panel="true"]')).toBeVisible()
}

function dayItems(page: Page, dayId: string): Locator {
  return page.locator(`[data-day-id="${dayId}"] [data-item-id]`)
}

test.describe('List fallback view', () => {
  test('toggles into list mode and keeps that mode across reloads', async ({
    seededPage,
  }) => {
    await gotoListMode(seededPage)

    await seededPage.reload()

    await expect(seededPage.locator('[data-view-mode="list"][aria-pressed="true"]')).toBeVisible()
    await expect(seededPage.locator('[data-map-panel="true"]')).toBeVisible()
    await expect(seededPage.getByText('Map coming in Epic 3')).toBeVisible()
  })

  test('opens item details from a list row without leaving list mode', async ({
    seededPage,
  }) => {
    await gotoListMode(seededPage)

    await seededPage.locator('[data-item-select="item-3"]').click()

    await expect(seededPage.getByRole('heading', { name: 'Tokyo Station' })).toBeVisible()
    await expect(seededPage.locator('[data-view-mode="list"][aria-pressed="true"]')).toBeVisible()
    await expect(dayItems(seededPage, 'day-2').first()).toContainText('Tokyo Station')
  })
})
