import { MigrationRunner } from '@/shared/db/MigrationRunner'
import { migrations } from '@/shared/db/migrations'
import { isStorageFull } from '@/shared/db/storage-full'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'

/** A database that a test can start again, as after the end of the app. */
export interface TestDatabase {
  readonly db: ISqliteAdapter
  /** Opens the same file again, without a word to the old connection. */
  startAgain(): Promise<ISqliteAdapter>
}

interface Rule {
  readonly name: string
  readonly check: (test: TestDatabase) => Promise<void>
}

// The rules also run inside a page of the phone, so they cannot use `node:assert`.
function same(actual: unknown, wanted: unknown): void {
  const [found, right] = [actual, wanted].map((value) => JSON.stringify(value))
  if (found !== right) throw new Error(`Found ${found}, not ${right}.`)
}

const errorOf = (save: Promise<unknown>): Promise<unknown> =>
  save.then(
    () => undefined,
    (error: unknown) => error,
  )

async function refuses(save: Promise<unknown>, text: RegExp): Promise<void> {
  const error = await errorOf(save)
  if (!text.test(String(error)))
    throw new Error(`Wrong error: ${String(error)}`)
}

const one = async (db: ISqliteAdapter, sql: string, params?: unknown[]) =>
  (await db.execute(sql, params)).at(0)

const namesOf = async (db: Pick<ISqliteAdapter, 'execute'>) =>
  (await db.execute('SELECT name FROM rule_stops ORDER BY id')).map(
    ({ name }) => name,
  )

/** Makes a clean start for each rule. A file on a phone stays between two rules. */
export async function prepare(db: ISqliteAdapter): Promise<void> {
  await db.executeBatch([
    { sql: 'DROP TABLE IF EXISTS rule_stops' },
    { sql: 'DROP TABLE IF EXISTS rule_days' },
    { sql: 'CREATE TABLE rule_days (id INTEGER PRIMARY KEY, changes INTEGER)' },
    {
      sql: `CREATE TABLE rule_stops (
        id INTEGER PRIMARY KEY, name TEXT, price REAL, extra,
        day_id INTEGER REFERENCES rule_days(id) ON DELETE CASCADE)`,
    },
    { sql: 'INSERT INTO rule_days VALUES (1, 0)' },
    {
      sql: 'INSERT INTO rule_stops VALUES (?, ?, ?, ?, 1)',
      params: [1, 'Tram', 3.5, null],
    },
  ])
}

const add = (id: number, name: string) => ({
  sql: 'INSERT INTO rule_stops (id, name, day_id) VALUES (?, ?, 1)',
  params: [id, name],
})

/**
 * The rules that each database of Tabiki keeps. Issue 262 holds the reasons. They run
 * on the database of the browser and on the one of the phone.
 */
export const DATABASE_RULES: readonly Rule[] = [
  {
    name: 'gives each value back, and an empty value as null',
    async check({ db }) {
      const values = [
        '日本 "Café" 🚋; DELETE\nWHERE',
        0.1,
        1_800_000_000_000,
        null,
      ]
      await db.execute(
        'UPDATE rule_stops SET name = ?, price = ?, extra = ? WHERE id = 1',
        values.slice(0, 3),
      )
      const row = await one(
        db,
        'SELECT name, price, extra, NULL AS none FROM rule_stops',
      )
      same(row, {
        name: values[0],
        price: values[1],
        extra: values[2],
        none: null,
      })
      const empty = await one(db, 'SELECT ? AS gone', [undefined])
      same(empty, { gone: null })
    },
  },
  {
    name: 'keeps a whole number whole, also in a column for text',
    async check({ db }) {
      await db.execute('UPDATE rule_stops SET name = ?', [1])
      const row = await one(
        db,
        'SELECT name, typeof(?) AS whole, typeof(?) AS part FROM rule_stops',
        [1, 0.5],
      )
      same(row, { name: '1', whole: 'integer', part: 'real' })
    },
  },
  {
    name: 'knows the statements that Tabiki uses',
    async check({ db }) {
      await db.execute(
        `INSERT INTO rule_stops (id, name) VALUES (1, 'Bus')
         ON CONFLICT (id) DO UPDATE SET name = excluded.name`,
      )
      const row = await one(
        db,
        `WITH found AS (SELECT json_object('name', name) AS stop FROM rule_stops)
         SELECT json_extract(stop, '$.name') AS name FROM found`,
      )
      same(row, { name: 'Bus' })
    },
  },
  {
    name: 'takes the last step of a new version twice',
    async check({ db }) {
      const runner = new MigrationRunner(db)
      await runner.run(migrations)
      // The app can end after a step and before the note about it.
      await db.execute(
        `DELETE FROM _migrations
         WHERE version = (SELECT max(version) FROM _migrations)`,
      )
      await runner.run(migrations)
      const row = await one(db, 'SELECT count(*) AS steps FROM _migrations')
      same(row, { steps: migrations.length })
    },
  },
  {
    name: 'runs a trigger with several statements',
    async check({ db }) {
      await db.execute(`CREATE TRIGGER count_changes AFTER INSERT ON rule_stops
        BEGIN
          UPDATE rule_days SET changes = changes + 1;
          DELETE FROM rule_stops WHERE name = 'Old';
        END`)
      await db.executeBatch([add(2, 'Old'), add(3, 'Lunch')])
      same(await one(db, 'SELECT changes FROM rule_days'), {
        changes: 2,
      })
      same(await namesOf(db), ['Tram', 'Lunch'])
    },
  },
  {
    name: 'reads the values of a statement only after the check',
    async check({ db }) {
      const statement = add(2, 'too early')
      await db.executeBatch([statement], () => {
        statement.params = [2, 'after the check']
        return Promise.resolve()
      })
      same(await namesOf(db), ['Tram', 'after the check'])
    },
  },
  {
    name: 'changes nothing when the check refuses',
    async check({ db }) {
      const save = db.executeBatch([add(2, 'Lunch')], async (reader) => {
        same(await namesOf(reader), ['Tram'])
        throw new Error('refused')
      })
      await refuses(save, /refused/)
      same(await namesOf(db), ['Tram'])
    },
  },
  {
    name: 'changes nothing when the last statement fails, and names that error',
    async check({ db }) {
      const save = db.executeBatch([add(2, 'Lunch'), add(1, 'Twice')])
      await refuses(save, /UNIQUE|constraint/i)
      same(await namesOf(db), ['Tram'])
      await db.executeBatch([add(2, 'Lunch')])
      same(await namesOf(db), ['Tram', 'Lunch'])
    },
  },
  {
    name: 'keeps two saves of the same moment apart',
    async check({ db }) {
      await Promise.all([
        db.executeBatch([add(2, 'a'), add(3, 'b')]),
        db.executeBatch([add(4, 'c'), add(1, 'Twice')]).catch(() => undefined),
        db.executeBatch([add(5, 'd')]),
      ])
      same(await namesOf(db), ['Tram', 'a', 'b', 'd'])
    },
  },
  {
    name: 'removes the stops of a deleted day, also after a new start',
    async check({ startAgain }) {
      const db = await startAgain()
      await refuses(
        db.execute('INSERT INTO rule_stops (id, day_id) VALUES (9, 99)'),
        /FOREIGN KEY/i,
      )
      await db.execute('DELETE FROM rule_days\nWHERE id = 1')
      same(await namesOf(db), [])
    },
  },
  {
    name: 'says that the phone is full, and keeps the old trip',
    async check({ db }) {
      const pages = await one(db, 'PRAGMA page_count')
      // An older trip can leave free pages in the file, and they fill first.
      const free = await one(db, 'PRAGMA freelist_count')
      const text = 'x'.repeat((Number(free?.['freelist_count']) + 50) * 4096)
      await db.execute(
        `PRAGMA max_page_count = ${Number(pages?.['page_count'])}`,
      )
      try {
        const save = db.executeBatch([add(2, text)])
        const error = await errorOf(save)
        if (!isStorageFull(error)) {
          throw new Error(`No advice for: ${String(error)}`)
        }
        same(await namesOf(db), ['Tram'])
      } finally {
        await db.execute('PRAGMA max_page_count = 1073741823')
      }
    },
  },
]

/**
 * The page of the app can end while the app itself goes on. The browser frees its lock
 * when a page ends, and only a real browser shows that.
 */
export const PHONE_RULES: readonly Rule[] = [
  {
    name: 'waits for the disk at the end of each save',
    async check({ db }) {
      // 3 is EXTRA. FULL can lose the last save when the power goes.
      same(await one(db, 'PRAGMA synchronous'), { synchronous: 3 })
      same(await one(db, 'PRAGMA journal_mode'), { journal_mode: 'delete' })
    },
  },
  {
    name: 'takes back a half save after a new start of the page',
    async check({ db, startAgain }) {
      // The page dies here, so nobody ends this transaction.
      let isInside: () => void = () => undefined
      const inside = new Promise<void>((resolve) => (isInside = resolve))
      void db.executeBatch([], async (reader) => {
        await reader.execute("UPDATE rule_stops SET name = 'half'")
        isInside()
        await new Promise(() => undefined)
      })
      await inside
      const next = await startAgain()
      same(await namesOf(next), ['Tram'])
      await next.executeBatch([add(2, 'Lunch')])
      same(await namesOf(next), ['Tram', 'Lunch'])
    },
  },
]
