import { Given, Then, When } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import { restoreTicketHere, triedTwice } from '@test/helpers/restore-ticket'
import type { TrKipWorld } from '../support/world'

Given(
  'the Portugal sample has a ticket that Tabiki tried twice to prepare',
  async function (this: TrKipWorld) {
    await this.goto('/settings')
    await restoreTicketHere(this.page, 'ticket.pdf')
    await triedTwice(this.page)
  },
)

When('I open that ticket by hand', async function (this: TrKipWorld) {
  await this.goto('/trips/portugal-sample/bookings/sample-flight-out')
  await expect(
    this.page.getByText('PDF saved.', { exact: false }),
  ).toBeVisible()
  await this.page.getByRole('button', { name: 'Open ticket.pdf' }).click()
})

Then(
  'I can read the first page of the ticket',
  async function (this: TrKipWorld) {
    const dialog = this.page.getByRole('dialog')
    await expect(dialog.getByText('1 of 2')).toBeVisible()
    await expect(dialog.locator('canvas')).toBeVisible()
  },
)
