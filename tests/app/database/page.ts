/**
 * Runs inside the app, on the real database of the phone. The first start checks the
 * rules. Each later start looks whether the saves are whole. Then this page saves
 * without an end, until the phone kills it. Each line in the log starts with DATABASE.
 */
import { PhoneSqliteAdapter } from '@/shared/db/PhoneSqliteAdapter'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { DATABASE_RULES, PHONE_RULES, prepare } from './rules'

const STOPS = 300
/** Each save writes about 600 kB, so that many kills land inside a save. */
const NOTE_LENGTH = 2000
const LONGEST_PAUSE = 100

const say = (kind: string, text: string | number) =>
  console.log(`DATABASE ${kind} ${text}`)

async function open(): Promise<ISqliteAdapter> {
  const db = new PhoneSqliteAdapter()
  await db.init()
  return db
}

async function checkRules(): Promise<void> {
  for (const { name, check } of [...DATABASE_RULES, ...PHONE_RULES]) {
    try {
      const db = await open()
      await prepare(db)
      await check({ db, startAgain: open })
      say('RULE', name)
    } catch (error) {
      say('FAULT', `${name}: ${String(error)}`)
    }
  }
}

async function makeTrip(db: ISqliteAdapter): Promise<void> {
  await db.executeBatch([
    { sql: 'CREATE TABLE kill_trip (version INTEGER)' },
    {
      sql: 'CREATE TABLE kill_stops (id INTEGER PRIMARY KEY, version INTEGER, note TEXT)',
    },
    { sql: 'INSERT INTO kill_trip VALUES (0)' },
    ...Array.from({ length: STOPS }, (_, id) => ({
      sql: "INSERT INTO kill_stops VALUES (?, 0, '')",
      params: [id],
    })),
  ])
}

/** A whole trip has all stops, and each part comes from the same save. */
async function look(db: ISqliteAdapter): Promise<number> {
  const [trip] = await db.execute(
    `SELECT kill_trip.version AS version, count(*) AS stops,
       min(kill_stops.version) AS oldest, max(kill_stops.version) AS newest,
       sum(note <> '' AND note NOT LIKE kill_stops.version || ' %') AS strange
     FROM kill_trip, kill_stops`,
  )
  const [file] = await db.execute('PRAGMA integrity_check')
  const version = Number(trip?.['version'])
  const isWhole =
    trip?.['stops'] === STOPS &&
    trip['oldest'] === version &&
    trip['newest'] === version &&
    trip['strange'] === 0 &&
    file?.['integrity_check'] === 'ok'
  if (isWhole) say('WHOLE', version)
  else say('FAULT', `Half a save: ${JSON.stringify({ ...trip, ...file })}`)
  return version
}

async function saveUntilTheEnd(
  db: ISqliteAdapter,
  version: number,
): Promise<never> {
  for (let next = version + 1; ; next++) {
    const note = `${next} `.padEnd(NOTE_LENGTH, 'x')
    say('BEGIN', next)
    await db.executeBatch([
      { sql: 'UPDATE kill_trip SET version = ?', params: [next] },
      { sql: 'DELETE FROM kill_stops WHERE id >= ?', params: [STOPS / 2] },
      {
        sql: 'UPDATE kill_stops SET version = ?, note = ?',
        params: [next, note],
      },
      {
        sql: `WITH RECURSIVE stop (id) AS (
                SELECT ? UNION ALL SELECT id + 1 FROM stop WHERE id + 1 < ?)
              INSERT INTO kill_stops SELECT id, ?, ? FROM stop`,
        params: [STOPS / 2, STOPS, next, note],
      },
    ])
    say('SAVED', next)
    // The next save also writes the end of this one to the disk. So a cut of the power
    // must also come in a pause, or it cannot show that the last save was not safe.
    await new Promise((resolve) =>
      setTimeout(resolve, Math.random() * LONGEST_PAUSE),
    )
  }
}

async function run(): Promise<never> {
  const first = await open()
  const [table] = await first.execute(
    "SELECT name FROM sqlite_master WHERE name = 'kill_trip'",
  )
  if (!table) await checkRules()
  const db = await open()
  if (!table) await makeTrip(db)
  return saveUntilTheEnd(db, await look(db))
}

run().catch((error: unknown) =>
  say('FAULT', `The page ended: ${String(error)}`),
)
