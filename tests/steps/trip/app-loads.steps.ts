import { Given, Then } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import type { TrKipWorld } from '../support/world'

Given('I open the app', async function (this: TrKipWorld) {
  await this.page.goto('http://localhost:4173')
})

Then('I should see the trips page', async function (this: TrKipWorld) {
  await expect(this.page.locator('h1')).toHaveText('Trips')
})
