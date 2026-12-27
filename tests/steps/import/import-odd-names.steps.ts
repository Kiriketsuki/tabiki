import { Given, Then, When } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import type { TrKipWorld } from '../support/world'

const SAMPLE_DIR = resolve('tests/fixtures/portugal-sample')
const STOP = "name: 'Metro to the hotel'"

interface ImportWorld extends TrKipWorld {
  zip: Uint8Array
}

Given(
  'a zip of the sample trip where one stop has the line {string}',
  function (this: ImportWorld, line: string) {
    const entries = readdirSync(SAMPLE_DIR).map((name) => {
      const content = readFileSync(resolve(SAMPLE_DIR, name), 'utf-8')
      return [name, strToU8(content.replace(STOP, line))] as const
    })
    this.zip = zipSync(Object.fromEntries(entries))
  },
)

When('I upload the zip on the import page', async function (this: ImportWorld) {
  await this.goto('/import')
  await this.page.getByRole('button', { name: 'Upload', exact: true }).click()
  await this.page.locator('input[type="file"]').setInputFiles({
    name: 'portugal-sample.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(this.zip),
  })
  await this.page.getByRole('button', { name: 'Next' }).first().click()
})

Then('the import preview opens', async function (this: ImportWorld) {
  await expect(
    this.page.getByRole('button', { name: 'Import', exact: true }),
  ).toBeVisible()
  await expect(this.page.getByRole('alert')).toHaveCount(0)
})

Then(
  'the page reports the file {string} and line {int}',
  async function (this: ImportWorld, file: string, line: number) {
    await expect(this.page.getByRole('alert')).toContainText(
      `${file}, line ${line}`,
    )
  },
)
