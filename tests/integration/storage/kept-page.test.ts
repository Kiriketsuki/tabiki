// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { openAppDatabase } from '@test/helpers/app-database'
import { FakeIndexedDb } from '@test/helpers/fake-indexed-db'

// Safari keeps a page in memory when the person goes to the next one (issue 330). The
// two pages here have the real SQLite, the real locks of Node and one common store.

const NEXT_PAGE_MS = 4_000

/** Loads the app anew, as each page does. */
async function openPage(storage: FakeIndexedDb) {
  vi.resetModules()
  const { leavePage } = await import('@/shared/page-away')
  return { leavePage, opening: openAppDatabase({ storage }) }
}

/** The person leaves the page when it asks for this transaction. */
async function leaveAt(
  storage: FakeIndexedDb,
  count: number,
  work?: (db: ISqliteAdapter) => Promise<unknown>,
  { wakesUp = false } = {},
): Promise<void> {
  const page = await openPage(storage)
  const { db } = work ? await page.opening : { db: null }
  await new Promise<void>((left) => {
    let seen = 0
    storage.onTransaction = () => {
      seen += 1
      if (seen !== count) return
      // The browser runs the handlers of the page, and then it freezes the page.
      setImmediate(() => {
        page.leavePage()
        if (wakesUp) return left()
        setImmediate(() => {
          storage.freeze()
          left()
        })
      })
    }
    if (work && db) void work(db)
  })
  storage.onTransaction = () => undefined
}

async function openNextPage(storage: FakeIndexedDb): Promise<ISqliteAdapter> {
  const { opening } = await openPage(storage)
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error('The next page waits for ever.')),
      NEXT_PAGE_MS,
    )
  })
  try {
    return (await Promise.race([opening, late])).db
  } finally {
    clearTimeout(timer)
  }
}

/** Three trips in one save. Some megabytes do not fit into the memory of SQLite. */
const saveTrips = (db: ISqliteAdapter, bytes: number) =>
  db.executeBatch(
    ['one', 'two', 'three'].map((id) => ({
      sql: `INSERT INTO trips (id, format_version, name, start_date, end_date, home_currency, status, body, created_at, updated_at)
            VALUES (?, '1.0', 'Sample', '2027-05-10', '2027-05-16', 'SGD', 'planning', hex(zeroblob(?)), '2027-01-01', '2027-01-01')`,
      params: [id, bytes / 2],
    })),
  )

const check = async (db: ISqliteAdapter) =>
  (await db.execute('PRAGMA integrity_check'))[0]['integrity_check']

afterEach(() => vi.unstubAllGlobals())

describe('the page after a page that Safari keeps', () => {
  it.each([1, 2, 3, 5, 8, 12, 20, 30, 45, 60])(
    'opens when the person left the first start at transaction %i',
    async (count) => {
      const storage = new FakeIndexedDb()
      await leaveAt(storage, count)
      const db = await openNextPage(storage)
      expect(await check(db)).toBe('ok')
      expect(await db.execute('SELECT count(*) AS n FROM trips')).toEqual([
        { n: 0 },
      ])
    },
  )

  // The large save needs a journal and many transactions.
  it.each([
    ['small', 100, [1, 2, 3, 4, 5, 6, 8]],
    ['large', 3_000_000, [5, 100, 400, 1_000]],
  ])(
    'holds a %s save completely or not at all',
    async (_size, bytes, moments) => {
      for (const count of moments) {
        const storage = new FakeIndexedDb()
        // The save alone can need fewer transactions, so more reads follow it.
        await leaveAt(storage, count, async (db) => {
          await saveTrips(db, bytes)
          for (;;) await db.execute('SELECT id FROM trips')
        })
        const db = await openNextPage(storage)
        expect(await check(db)).toBe('ok')
        const [{ n }] = await db.execute('SELECT count(*) AS n FROM trips')
        expect([0, 3]).toContain(n)
      }
    },
    40_000,
  )
})

describe('a page that comes back', () => {
  // Safari runs the page again for a moment before it loads anew.
  it('leaves the rest of its save alone, because it lost the lock', async () => {
    for (const count of [5, 50, 200, 600]) {
      const storage = new FakeIndexedDb()
      await leaveAt(storage, count, (db) => saveTrips(db, 3_000_000), {
        wakesUp: true,
      })
      const next = await openNextPage(storage)
      await next.execute("UPDATE trips SET name = 'New name'")
      await next.execute('CREATE TABLE later (id INTEGER)')
      await new Promise((resolve) => setTimeout(resolve, 200))
      expect(await check(next)).toBe('ok')
      const third = await openNextPage(storage)
      expect(await check(third)).toBe('ok')
      expect(await third.execute('SELECT * FROM later')).toEqual([])
    }
  }, 40_000)

  it('does no more work with the locks that it lost', async () => {
    const storage = new FakeIndexedDb()
    const page = await openPage(storage)
    const { db } = await page.opening
    page.leavePage()
    const before = storage.commits.length
    const answered = vi.fn()
    db.execute("UPDATE trips SET name = 'Old page'").then(answered, answered)

    const next = await openNextPage(storage)
    expect(await check(next)).toBe('ok')
    expect(answered).not.toHaveBeenCalled()
    expect(storage.commits.length).toBe(before)
  })
})
