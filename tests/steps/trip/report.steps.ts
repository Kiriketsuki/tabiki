import { Given, Then, When } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import type { TrKipWorld } from '../support/world'

const note = 'The map stayed blank.'

Given('I open Settings and lose the signal', async function (this: TrKipWorld) {
  await this.goto('/settings')
  await expect(
    this.page.getByRole('button', { name: 'Make a report' }),
  ).toBeVisible()
  await this.context.setOffline(true)
})

When('I make a report', async function (this: TrKipWorld) {
  await this.page.getByRole('button', { name: 'Make a report' }).click()
})

Then('I can read the report without a note', async function (this: TrKipWorld) {
  const file = this.page.getByRole('region', { name: 'Report file' })
  await expect(file).toContainText('Version')
  await expect(file).not.toContainText('What happened?')
})

When('I add my own words to the report', async function (this: TrKipWorld) {
  await this.page.getByLabel('What happened?').fill(note)
})

Then(
  'my words come last and disappear when I close the report',
  async function (this: TrKipWorld) {
    const file = this.page.getByRole('region', { name: 'Report file' })
    await expect(file).toContainText('What happened?')
    expect((await file.textContent())?.trimEnd()).toMatch(
      /The map stayed blank\.$/,
    )
    await this.page
      .getByRole('dialog')
      .getByRole('button', { name: 'Close' })
      .click()
    await this.page.getByRole('button', { name: 'Make a report' }).click()
    await expect(this.page.getByLabel('What happened?')).toHaveValue('')
    await expect(file).not.toContainText(note)
  },
)
