import { Given, Then, When } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import { failFrame } from '@test/helpers/fail-frame'
import type { TrKipWorld } from '../support/world'

Given('I open the app', async function (this: TrKipWorld) {
  await this.goto('/')
})

Then('I should see the trips page', async function (this: TrKipWorld) {
  await expect(
    this.page.getByRole('region', { name: 'Your trips' }),
  ).toBeVisible()
  await expect(this.page.getByRole('link', { name: 'Trips' })).toBeVisible()
})

When(
  'I open Settings and the frame cannot start',
  async function (this: TrKipWorld) {
    await failFrame(this.page)
    await this.goto('/settings')
  },
)

Then(
  'I can try again, save a backup or delete all trips',
  async function (this: TrKipWorld) {
    for (const name of [
      'Try again',
      'Back up everything',
      'Delete all trips',
    ]) {
      await expect(this.page.getByRole('button', { name })).toBeEnabled()
    }
  },
)
