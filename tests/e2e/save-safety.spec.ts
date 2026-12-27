import { expect, test, type Page } from '@playwright/test'
import { importSample, stubNetwork } from '@test/helpers/real-database'

// These tests use the real database. They must not set window.__e2e_db__.

const TRIP_NAME = 'Portugal Sample'

// The app saves the routes of a new trip one by one after the import, so a save
// is always in progress when these tests stop the page. The old storage file
// could not repair a save that stopped after its fourth write.
const LAST_WRITE_OF_A_SAVE = 4
const RELOAD_AT_WRITES = [2, 11, 23]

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
      sessionStorage.setItem(DONE_KEY, 'yes')
      window.location.reload()
    }
    return request
  }
}

/** Firefox and WebKit refuse a load that starts while the page still reloads. */
async function openWhenFree(page: Page, path = '/'): Promise<void> {
  await expect(async () => {
    await page.goto(path)
  }).toPass({ timeout: 20_000 })
}

async function expectTripOnTwoLoads(page: Page): Promise<void> {
  // The first load can repair the database. The second load proves the result.
  for (const load of ['first', 'second']) {
    await openWhenFree(page)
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
    await importSample(page)
    await dieAfterWriteOfSave(page, LAST_WRITE_OF_A_SAVE)
    await expectTripOnTwoLoads(page)
  })

  for (const target of RELOAD_AT_WRITES) {
    test(`keeps the trip when the page reloads at write ${target}`, async ({
      page,
    }) => {
      await stubNetwork(page)
      await importSample(page)
      const reloaded = page.waitForEvent('domcontentloaded')
      await page.evaluate(reloadAtWrite, target)
      await reloaded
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
      await openWhenFree(page, '/import')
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
