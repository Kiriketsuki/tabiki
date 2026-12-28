import type { Locator, Page } from '@playwright/test'

/** The time fields of a page or a window, in the order in which they stand. */
export const timeFields = (scope: Page | Locator): Locator =>
  scope.locator('input[data-time-field]')
