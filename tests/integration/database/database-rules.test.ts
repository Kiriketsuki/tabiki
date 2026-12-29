// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  PhoneSqliteAdapter,
  type TripDatabase,
} from '@/shared/db/PhoneSqliteAdapter'
import { MigrationRunner } from '@/shared/db/MigrationRunner'
import { migrations } from '@/shared/db/migrations'
import { openAppDatabase } from '@test/helpers/app-database'
import { saveFullSampleTrip } from '@test/helpers/full-sample-trip'
import { fakeTripDatabase } from '@test/helpers/phone-database'
import { startDatabasePage } from '../../app/database/android-page'
import { checkImportedValues } from '../../app/database/import-values'
import { DATABASE_RULES, PHONE_RULES, prepare } from '../../app/database/rules'

let folder: string
let phones: TripDatabase[]
beforeEach(() => {
  phones = []
  folder = mkdtempSync(join(tmpdir(), 'tabiki-rules-'))
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})
afterEach(async () => {
  // Windows keeps an open file, so each database closes first.
  await Promise.all(phones.map((phone) => phone.delete()))
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  rmSync(folder, { recursive: true, force: true })
})

function newPhone(): TripDatabase {
  const phone = fakeTripDatabase(join(folder, `${phones.length}.db`))
  phones = [...phones, phone]
  return phone
}

async function phoneDatabase(phone = newPhone()) {
  const db = new PhoneSqliteAdapter(phone)
  await db.init()
  return { db, startAgain: async () => (await phoneDatabase(phone)).db }
}

async function browserDatabase() {
  const { db, storage } = await openAppDatabase()
  return {
    db,
    startAgain: async () => {
      const { state } = storage
      return (await openAppDatabase({ state })).db
    },
  }
}

describe.each([
  { name: 'the browser', open: browserDatabase, rules: DATABASE_RULES },
  {
    name: 'the phone',
    open: phoneDatabase,
    rules: [...DATABASE_RULES, ...PHONE_RULES],
  },
])('the database of $name', ({ open, rules }) => {
  it.each(rules)('$name', async ({ check }) => {
    const test = await open()
    await prepare(test.db)
    await check(test)
  })
})

it('keeps every saved row when the import rule runs twice after a transfer', async () => {
  const { db, tables } = await openAppDatabase()
  await saveFullSampleTrip(db)
  const before = await tables()
  // The app stopped before the previous check could remove its trip.
  await db.execute(`INSERT INTO trips
    (id, format_version, name, start_date, end_date, home_currency, created_at, updated_at)
    SELECT 'rule-import-values', format_version, name, start_date, end_date, home_currency, created_at, updated_at
    FROM trips WHERE id = 'portugal-sample'`)
  for (let attempt = 0; attempt < 2; attempt++) {
    await checkImportedValues(db)
    expect(await tables()).toEqual(before)
  }
})

describe('the database of the phone', () => {
  it('runs the Android probe after the app has left the connection', async () => {
    const phone = newPhone()
    const { db: app } = await phoneDatabase(phone)
    await app.execute('CREATE TABLE sample (n INTEGER)')
    await app.execute('INSERT INTO sample VALUES (1)')
    let inApp = true
    const probe = () =>
      phoneDatabase({
        ...phone,
        async run(call) {
          const answer = await phone.run(call)
          // A pending task of the old page can start between two setup statements.
          if (inApp && call.sql === 'PRAGMA journal_mode = DELETE') {
            await app.execute('BEGIN')
            await app.execute('UPDATE sample SET n = 2')
          }
          return answer
        },
      })
    await expect(probe()).rejects.toThrow(
      /Safety level may not be changed inside a transaction/i,
    )
    expect(await app.execute('SELECT n FROM sample')).toEqual([{ n: 2 }])

    // Leave the transaction open, as when Android drops the old document.
    const home = 'https://localhost/'
    const replaceState = vi.fn()
    const nativePromise = vi
      .fn()
      .mockReturnValueOnce(new Promise(() => undefined))
      .mockResolvedValue({ wasRestored: false })
    vi.stubGlobal('window', { Capacitor: { nativePromise } })
    vi.stubGlobal('history', { replaceState })
    const page = {
      url: () => home,
      goto(url: string) {
        expect(url).toBe(home + 'privacy.html')
        inApp = false
        vi.stubGlobal('document', { URL: url, querySelector: () => null })
        return Promise.resolve()
      },
      on: vi.fn(),
      async evaluate(work: string | (() => Promise<void>)) {
        if (typeof work === 'function') return work()
        expect(work).toBe('probe')
        expect(replaceState).toHaveBeenCalledWith(null, '', '/')
        expect(nativePromise).toHaveBeenCalledTimes(2)
        const { db } = await probe()
        expect(await db.execute('SELECT n FROM sample')).toEqual([{ n: 1 }])
        expect(await db.execute('PRAGMA synchronous')).toEqual([
          { synchronous: 3 },
        ])
      },
    }
    const evaluate = vi.spyOn(page, 'evaluate')
    await startDatabasePage(page as unknown as Page, 'probe', vi.fn())
    expect(evaluate).toHaveBeenLastCalledWith('probe')
  })

  it.each([
    ['/', false],
    ['/privacy.html', true],
  ] as const)(
    'refuses a different document or a running app (%s, %s)',
    async (path, mounted) => {
      vi.stubGlobal('document', {
        URL: 'https://localhost' + path,
        querySelector: (selector: string) => mounted && selector === '#app',
      })
      const page = {
        url: () => 'https://localhost/',
        goto: vi.fn(),
        evaluate: (work: () => Promise<void>) => work(),
      }
      await expect(
        startDatabasePage(page as unknown as Page, 'probe', vi.fn()),
      ).rejects.toThrow('separate page')
    },
  )

  it('starts when the phone loses the first answer of a page', async () => {
    const phone = newPhone()
    let calls = 0
    const losesFirst: TripDatabase = {
      ...phone,
      async open() {
        await phone.open()
        if (++calls === 1) await new Promise(() => undefined)
      },
    }
    const { db } = await phoneDatabase(losesFirst)
    expect(await db.execute('SELECT 1 AS one')).toEqual([{ one: 1 }])
  })

  it('never gives an empty list while it is closed', async () => {
    const phone = newPhone()
    const db = new PhoneSqliteAdapter(phone)
    await expect(db.execute('SELECT 1')).rejects.toThrow('init()')
    await db.init()
    await phone.delete()
    await expect(db.execute('SELECT 1')).rejects.toThrow('not open')
  })

  it('refuses to start when the links of a trip have no protection', async () => {
    const phone = newPhone()
    const db = new PhoneSqliteAdapter({
      ...phone,
      run: (call) =>
        phone.run({ ...call, sql: call.sql.replace('= ON', '= OFF') }),
    })
    await expect(db.init()).rejects.toThrow('does not protect')
    await expect(db.execute('SELECT 1')).rejects.toThrow('init()')
  })

  it('gets each step of a new database as one statement', async () => {
    const { db } = await phoneDatabase()
    await new MigrationRunner(db).run(migrations)
    const rows = await db.execute('SELECT count(*) AS trips FROM trips')
    expect(rows).toEqual([{ trips: 0 }])
    await expect(db.execute('SELECT 1; SELECT 2')).rejects.toThrow('alone')
  })

  it('refuses a value that SQLite cannot hold', async () => {
    const { db } = await phoneDatabase()
    for (const value of [Number.NaN, true, {}, new Uint8Array(1)]) {
      await expect(db.execute('SELECT ?', [value])).rejects.toThrow('type')
    }
  })
})
