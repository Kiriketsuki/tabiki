import { Given, Then, When } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { twoCodes } from '@test/helpers/import-values'
import type { TrKipWorld } from '../support/world'

const SAMPLE_DIR = resolve('tests/fixtures/portugal-sample')
const STOP = "name: 'Metro to the hotel'"

interface ImportWorld extends TrKipWorld {
  zip: Uint8Array
}

type Edit = (name: string, content: string) => string

function sampleZip(
  edit: Edit,
  prefix = '',
  extra: Record<string, Uint8Array> = {},
): Uint8Array {
  const entries = readdirSync(SAMPLE_DIR).map((name) => {
    const content = readFileSync(resolve(SAMPLE_DIR, name), 'utf-8')
    return [`${prefix}${name}`, strToU8(edit(name, content))] as const
  })
  return zipSync({ ...Object.fromEntries(entries), ...extra })
}

Given(
  'a zip of the sample trip with two booking codes and two prices for one flight',
  function (this: ImportWorld) {
    this.zip = sampleZip(twoCodes)
  },
)

Then('the flight shows both booking codes', async function (this: ImportWorld) {
  await this.goto('/trips/portugal-sample/bookings/sample-flight-out')
  await expect(this.page.getByText('ABC, DEF', { exact: true })).toBeVisible()
})

Given(
  'a zip of the sample trip where one stop has the line {string}',
  function (this: ImportWorld, line: string) {
    this.zip = sampleZip((_name, content) => content.replace(STOP, line))
  },
)

Given(
  'a zip of the sample trip with {int} extra trip files',
  function (this: ImportWorld, count: number) {
    const extra = Array.from(
      { length: count },
      (_, i) => [`more/day-${i}.trkip`, new Uint8Array()] as const,
    )
    this.zip = sampleZip((_name, text) => text, '', Object.fromEntries(extra))
  },
)

Given(
  'a zip of the sample trip as macOS makes it',
  function (this: ImportWorld) {
    this.zip = sampleZip((_name, content) => content, 'trips/portugal/', {
      '__MACOSX/trips/portugal/._day-1.trkip': new Uint8Array([0, 5, 22, 7]),
    })
  },
)

Given(
  'a zip of the sample trip where two days have the same date',
  function (this: ImportWorld) {
    this.zip = sampleZip((name, content) =>
      name === 'day-2.trkip'
        ? content.replace('2027-05-11', '2027-05-10')
        : content,
    )
  },
)

Given(
  'a zip of the sample trip where day 2 belongs to the trip {string}',
  function (this: ImportWorld, slug: string) {
    this.zip = sampleZip((name, content) =>
      name === 'day-2.trkip'
        ? content.replace(/^trip: .*$/m, `trip: ${slug}`)
        : content,
    )
  },
)

When('I upload the zip on the import page', async function (this: ImportWorld) {
  await this.goto('/import')
  await this.page.locator('input[type="file"]').setInputFiles({
    name: 'portugal-sample.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(this.zip),
  })
})

Then('the import preview opens', async function (this: ImportWorld) {
  await expect(
    this.page.getByRole('button', { name: 'Import', exact: true }),
  ).toBeVisible()
  await expect(this.page.getByRole('alert')).toHaveCount(0)
})

Then(
  'the preview warns {string}',
  async function (this: ImportWorld, warning: string) {
    await this.page.getByRole('button', { name: 'to check' }).click()
    await expect(this.page.getByText(warning)).toBeVisible()
  },
)

Then(
  'the page reports the file {string} and line {int}',
  async function (this: ImportWorld, file: string, line: number) {
    await expect(this.page.getByRole('alert')).toContainText(
      `${file}, line ${line}`,
    )
  },
)

Then(
  'nobody can import the previewed trip',
  async function (this: ImportWorld) {
    await expect(
      this.page.getByRole('button', { name: 'Import', exact: true }),
    ).toBeDisabled()
  },
)

When('I import the previewed trip', async function (this: ImportWorld) {
  await this.page.getByRole('button', { name: 'Import', exact: true }).click()
})

Then(
  'the trip {string} opens',
  async function (this: ImportWorld, slug: string) {
    await expect(this.page).toHaveURL(new RegExp(`/trips/${slug}$`))
  },
)

Then(
  'the page shows the reason {string}',
  async function (this: ImportWorld, reason: string) {
    await expect(this.page.getByRole('alert')).toContainText(reason)
  },
)
