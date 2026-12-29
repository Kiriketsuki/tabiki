import { Given, Then, When } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import { instantAt } from '@/shared/clock'
import {
  itemsOfDay,
  removeItems,
  sampleTrip,
  seedOf,
  withNotes,
} from '@test/helpers/sample-trip'
import type { TrKipWorld } from '../support/world'

const ZONES: Record<string, string> = {
  Lisbon: 'Europe/Lisbon',
  Singapore: 'Asia/Singapore',
}

Given('the sample trip is on the phone', async function (this: TrKipWorld) {
  await this.seedTables(seedOf(sampleTrip()))
})

Given(
  /^the sample trip is on the phone, with no stops on (\S+)$/,
  async function (this: TrKipWorld, date: string) {
    const trip = sampleTrip()
    await this.seedTables(seedOf(removeItems(trip, itemsOfDay(trip, date))))
  },
)

Given(
  /^the sample trip is on the phone, with the note "([^"]*)" on (\S+)$/,
  async function (this: TrKipWorld, note: string, date: string) {
    await this.seedTables(seedOf(withNotes(sampleTrip(), date, note)))
  },
)

Given(
  /^the clock shows (\S+) on (\S+) in (\S+)$/,
  async function (this: TrKipWorld, time: string, date: string, place: string) {
    const session = await this.context.newCDPSession(this.page)
    await session.send('Emulation.setTimezoneOverride', {
      timezoneId: ZONES[place],
    })
    await this.page.clock.install({ time: instantAt(date, time, ZONES[place]) })
  },
)

Given(
  'I open Settings with no trips in the saved list for Today',
  async function (this: TrKipWorld) {
    await this.page.addInitScript(() =>
      localStorage.setItem('tabiki:coming-trips', '[]'),
    )
    await this.goto('/settings')
    await expect(this.page.getByRole('link', { name: 'Trips' })).toBeVisible()
    await expect(this.page.getByRole('link', { name: 'Today' })).toHaveCount(0)
  },
)

When('I open the Today screen', async function (this: TrKipWorld) {
  await this.goto('/trips/portugal-sample/today')
  await expect(this.page.locator('.today__day')).toBeVisible()
})

When('{int} minutes pass', async function (this: TrKipWorld, minutes: number) {
  await this.page.clock.fastForward(minutes * 60_000)
})

When('I tap {string}', async function (this: TrKipWorld, text: string) {
  await this.page.getByText(text, { exact: true }).click()
})

Then(
  'the screen says {string}',
  async function (this: TrKipWorld, headline: string) {
    const line = this.page.locator('.today__headline')
    if (headline) await expect(line).toHaveText(headline)
    else await expect(line).toHaveCount(0)
  },
)

Then(
  'the next stop is {string} at {string} with the label {string}',
  async function (this: TrKipWorld, name: string, time: string, label: string) {
    const next = this.page.getByRole('region', { name })
    await expect(next.getByRole('heading')).toHaveText(name)
    await expect(next.getByText(time, { exact: true })).toBeVisible()
    await expect(next.getByText(label, { exact: true })).toBeVisible()
  },
)

Then(
  'the line at the top shows {string}, {string} and {string}',
  async function (this: TrKipWorld, label: string, name: string, code: string) {
    const line = this.page.locator('.today-current')
    await expect(line).toHaveCount(1)
    for (const text of [label, name, code])
      await expect(line).toContainText(text)
  },
)

Then('there is no next stop', async function (this: TrKipWorld) {
  await expect(this.page.locator('.today-next')).toHaveCount(0)
  await expect(this.page.locator('.today__body button')).toHaveCount(0)
})

Then(
  'the link {string} leads to {string}',
  async function (this: TrKipWorld, name: string, path: string) {
    await expect(this.page.getByRole('link', { name })).toHaveAttribute(
      'href',
      path,
    )
  },
)

Then(
  'a sheet with the title {string} shows {string}',
  async function (this: TrKipWorld, title: string, text: string) {
    const sheet = this.page.getByRole('dialog', { name: title })
    await expect(sheet.getByText(text)).toBeVisible()
  },
)
