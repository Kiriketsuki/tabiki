import { Given, Then } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import type { TrKipWorld } from '../support/world'

Given('I open the app', async function (this: TrKipWorld) {
  await this.goto('/')
})

Then('I should see the trips page', async function (this: TrKipWorld) {
  await expect(
    this.page.getByRole('region', { name: 'Field Journal' }),
  ).toBeVisible()
  await expect(this.page.getByRole('link', { name: 'Trips' })).toBeVisible()
})
