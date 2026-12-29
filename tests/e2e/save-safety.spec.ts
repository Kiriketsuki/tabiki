import { expect, test, type Page } from '@playwright/test'
import {
  importSample,
  previewSample,
  stubNetwork,
} from '@test/helpers/real-database'

// These tests use the real database. They must not set window.__e2e_db__.

const TRIP_NAME = 'Portugal Sample'

// The import of a second trip is one save with about 25 writes. These tests stop the
// page in the middle of it. The old storage file could not repair a save that stopped
// after its fourth write.
const LAST_WRITE_OF_A_SAVE = 4
const RELOAD_AT_WRITES = [2, 11, 23]
const HIT_KEY = 'save-safety-hit'
const DONE_KEY = 'save-safety-reloaded'

/**
 * Lets the next save make its n-th write, then stops all storage requests. The
 * browser commits the writes that it already has, and the page reloads.
 */
async function dieAfterWriteOfSave(page: Page, lastWrite: number) {
  await page.evaluate(
    ({ target, hitKey }) => {
      sessionStorage.removeItem(hitKey)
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
              sessionStorage.setItem(hitKey, String(target))
              dead = true
            })
          }
        }
        return request
      }
    },
    { target: lastWrite, hitKey: HIT_KEY },
  )
}

/**
 * Reloads the page in the same task as the n-th write, with no other change.
 * It also works as an init script, and then it acts on the first load only.
 */
function reloadAtWrite(target: number): void {
  const DONE_KEY = 'save-safety-reloaded'
  if (sessionStorage.getItem(DONE_KEY)) return
  const { put } = IDBObjectStore.prototype
  let writes = 0
  IDBObjectStore.prototype.put = function (value: unknown) {
    const request = put.call(this, value)
    writes += 1
    if (writes === target) {
      sessionStorage.setItem(DONE_KEY, String(target))
      window.location.reload()
    }
    return request
  }
}

/** Imports the trip, and stops before the import of a copy with a new name. */
async function prepareSecondImport(page: Page): Promise<void> {
  await importSample(page)
  await previewSample(page, (_name, text) =>
    text
      .replace(/^(slug|trip): portugal-sample$/m, '$1: lisbon-again')
      .replace(/^name: Portugal Sample$/m, 'name: Lisbon again'),
  )
  await expect(importButton(page)).toBeEnabled()
}

const importButton = (page: Page) =>
  page.getByRole('button', { name: 'Import', exact: true })

async function expectTripOnTwoLoads(page: Page): Promise<void> {
  // The first load can repair the database. The second load proves the result.
  for (const load of ['first', 'second']) {
    await page.goto('/')
    await expect(
      page.getByText(TRIP_NAME).first(),
      `the trip on the ${load} load`,
    ).toBeVisible({ timeout: 30_000 })
  }
}

test.describe('Save safety with the real database', () => {
  // Each test starts the real database up to four times.
  test.describe.configure({ timeout: 90_000 })

  test('keeps the trip when the page dies after the fourth write of a save', async ({
    page,
  }) => {
    await stubNetwork(page)
    await prepareSecondImport(page)
    await dieAfterWriteOfSave(page, LAST_WRITE_OF_A_SAVE)
    const reloaded = page.waitForEvent('domcontentloaded')
    await importButton(page).click()
    await reloaded
    expect(
      await page.evaluate((key) => sessionStorage.getItem(key), HIT_KEY),
    ).toBe(String(LAST_WRITE_OF_A_SAVE))
    await expectTripOnTwoLoads(page)
  })

  for (const target of RELOAD_AT_WRITES) {
    test(`keeps the trip when the page reloads at write ${target}`, async ({
      page,
    }) => {
      await stubNetwork(page)
      await prepareSecondImport(page)
      await page.evaluate(reloadAtWrite, target)
      const reloaded = page.waitForEvent('domcontentloaded')
      await importButton(page).click()
      await reloaded
      expect(
        await page.evaluate((key) => sessionStorage.getItem(key), DONE_KEY),
      ).toBe(String(target))
      await expectTripOnTwoLoads(page)
    })

    test(`starts again when the first start stops at write ${target}`, async ({
      page,
    }) => {
      await stubNetwork(page)
      await page.addInitScript(reloadAtWrite, target)
      await page.goto('/')
      await page.waitForFunction(() => {
        const [load] = performance.getEntriesByType('navigation')
        return (load as PerformanceNavigationTiming).type === 'reload'
      })
      expect(
        await page.evaluate((key) => sessionStorage.getItem(key), DONE_KEY),
      ).toBe(String(target))
      await importSample(page)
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
    await expect(
      page.getByRole('alert').filter({ hasText: 'Your trips did not open' }),
    ).toBeVisible()
  })
})
