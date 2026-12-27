import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'

// These tests use the real database. They must not set window.__e2e_db__.

const SAMPLE_DIR = 'tests/fixtures/portugal-sample'
const TRIP_NAME = 'Portugal Sample'

// The app saves the routes of a new trip one by one after the import, so a save
// is always in progress when these tests stop the page.
const LAST_WRITES_OF_A_SAVE = [1, 2, 4, 5, 12, 24]
const RELOAD_AT_WRITES = [8, 15]

function zipSample(): Buffer {
  const files = readdirSync(SAMPLE_DIR).map((name) => [
    name,
    strToU8(readFileSync(join(SAMPLE_DIR, name), 'utf8')),
  ])
  return Buffer.from(
    zipSync(Object.fromEntries(files) as Record<string, Uint8Array>),
  )
}

async function stubNetwork(page: Page): Promise<void> {
  await page.route(/^https:\/\//, (route) => route.abort())
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  )
}

async function importSample(page: Page): Promise<void> {
  await page.goto('/import')
  await page.getByText('Upload', { exact: true }).first().click()
  await page.locator('input[type=file]').setInputFiles({
    name: 'portugal-sample.zip',
    mimeType: 'application/zip',
    buffer: zipSample(),
  })
  await page.getByRole('button', { name: /next/i }).last().click()
  await page
    .getByRole('button', { name: /^\s*import/i })
    .last()
    .click()
  await page.waitForURL(/\/trips\/portugal/)
}

/**
 * Lets the next save make its n-th write, then stops all storage requests. The
 * browser commits the writes that it already has, and the page reloads.
 */
async function dieAfterWriteOfSave(page: Page, lastWrite: number) {
  const reloaded = page.waitForEvent('domcontentloaded')
  await page.evaluate((target) => {
    const { put, delete: remove } = IDBObjectStore.prototype
    const { transaction } = IDBDatabase.prototype

    let save: IDBTransaction | null = null
    let writes = 0
    let dead = false
    const stopIfDead = () => {
      if (dead) throw new Error('This page is gone.')
    }

    IDBDatabase.prototype.transaction = function (...args) {
      stopIfDead()
      return transaction.apply(this, args)
    }
    IDBObjectStore.prototype.delete = function (query) {
      stopIfDead()
      return remove.call(this, query)
    }
    IDBObjectStore.prototype.put = function (value: unknown) {
      stopIfDead()
      const request = put.call(this, value)
      if (save === null) {
        save = this.transaction
        save.addEventListener('complete', () => {
          dead = true
          window.location.reload()
        })
      }
      if (this.transaction === save) {
        writes += 1
        if (writes === target) {
          request.addEventListener('success', () => {
            dead = true
          })
        }
      }
      return request
    }
  }, lastWrite)
  await reloaded
}

/** Reloads the page in the same task as the n-th write, with no other change. */
async function reloadAtWrite(page: Page, target: number): Promise<void> {
  const reloaded = page.waitForEvent('domcontentloaded')
  await page.evaluate((stopAt) => {
    const { put } = IDBObjectStore.prototype
    let writes = 0
    IDBObjectStore.prototype.put = function (value: unknown) {
      const request = put.call(this, value)
      writes += 1
      if (writes === stopAt) window.location.reload()
      return request
    }
  }, target)
  await reloaded
}

async function expectTripOnTwoLoads(page: Page): Promise<void> {
  // The first load can repair the database. The second load proves the result.
  for (const load of ['first', 'second']) {
    await page.goto('/')
    await expect(
      page.getByText(TRIP_NAME).first(),
      `the trip on the ${load} load`,
    ).toBeVisible({ timeout: 15_000 })
  }
}

test.describe('Save safety with the real database', () => {
  for (const lastWrite of LAST_WRITES_OF_A_SAVE) {
    test(`keeps the trip when a save stops after write ${lastWrite}`, async ({
      page,
    }) => {
      await stubNetwork(page)
      await importSample(page)
      await dieAfterWriteOfSave(page, lastWrite)
      await expectTripOnTwoLoads(page)
    })
  }

  for (const target of RELOAD_AT_WRITES) {
    test(`keeps the trip when the page reloads at write ${target}`, async ({
      page,
    }) => {
      await stubNetwork(page)
      await importSample(page)
      await reloadAtWrite(page, target)
      await expectTripOnTwoLoads(page)
    })
  }

  test('shows a clear message when the database does not open', async ({
    page,
  }) => {
    await stubNetwork(page)
    await page.addInitScript(() => {
      IDBFactory.prototype.open = () => {
        throw new Error('no storage')
      }
    })
    await page.goto('/')
    await expect(page.getByRole('alert')).toContainText(
      'Your trips did not open',
    )
  })
})
