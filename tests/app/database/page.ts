/**
 * Runs inside the app, on the real database of the phone. The first start checks the
 * rules. Each later start looks whether the saves are whole. Then this page saves
 * without an end, until the phone kills it. Each line in the log starts with DATABASE.
 */
import { PhoneSqliteAdapter } from '@/shared/db/PhoneSqliteAdapter'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import {
  cleanAttachments,
  withAttachmentAccess,
} from '@/domains/booking/services/attachment-cleanup'
import { AttachmentService } from '@/domains/booking/services/AttachmentService'
import { phoneFiles } from '@/domains/booking/services/phone-files'
import { saveWithFiles } from '@/domains/trip-data/services/file-copies'
import {
  contentOf,
  FILE_RULES,
  hasContent,
  PHONE_FILE_RULES,
  prepareFiles,
} from './file-rules'
import { DATABASE_RULES, PHONE_RULES, prepare } from './rules'

const STOPS = 300
/** Each save writes about 600 kB, so that many kills land inside a save. */
const NOTE_LENGTH = 2000
const LONGEST_PAUSE = 100
/** A large ticket goes to the phone in three pieces, so a kill can come between them. */
const ticketBytes = (version: number) => (version % 2 ? 2_000_000 : 200_000)

const NEW_TICKET = 'kill-test/new.pdf'

const files = phoneFiles()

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
  for (const { name, check } of [...FILE_RULES, ...PHONE_FILE_RULES]) {
    try {
      await withAttachmentAccess(async () => {
        await prepareFiles(files)
        await check(files)
      })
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

/**
 * Tabiki removes each file at its start that no row names. It reads this table too, and
 * a row here needs no booking.
 */
const TICKETS = "_removed_rows WHERE removed_at = 'kill test'"

const ticketsOf = (db: ISqliteAdapter) =>
  db.execute(
    `SELECT json_extract(row, '$.file_path') AS path,
       json_extract(row, '$.version') AS version FROM ${TICKETS}`,
  )

const nameTicket = (path: string, version: number) => ({
  sql: `INSERT INTO _removed_rows (table_name, row, removed_at)
        VALUES ('booking_attachments',
          json_object('file_path', ?, 'version', ?), 'kill test')`,
  params: [path, version],
})

/** Each row must have its whole file. A file without a row does no harm. */
async function lookAtTickets(
  db: ISqliteAdapter,
  version: number,
): Promise<void> {
  const rows = await ticketsOf(db)
  const versions = rows.map((row) => Number(row['version'])).join()
  if (version > 0 && versions !== String(version))
    say('FAULT', `Save ${version} has the tickets of: ${versions}`)
  for (const row of rows) {
    const version = Number(row['version'])
    const wanted = contentOf(ticketBytes(version), version)
    const file = await files.get(String(row['path']))
    if (!(await hasContent(file, wanted)))
      say('FAULT', `A row lost its file: ${JSON.stringify(row)}`)
  }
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
  await lookAtTickets(db, version)
  if (isWhole) say('WHOLE', version)
  else say('FAULT', `Half a save: ${JSON.stringify({ ...trip, ...file })}`)
  return version
}

/** Gives the ticket of one save to the code of the app that copies a trip. */
class NewTicket extends AttachmentService {
  constructor(private readonly ticket: Blob) {
    super()
  }

  override readAttachment(path: string): Promise<Blob> {
    return path === NEW_TICKET
      ? Promise.resolve(this.ticket)
      : super.readAttachment(path)
  }
}

/** The app puts the file and the row in order, so a wrong order there fails here. */
async function save(db: ISqliteAdapter, next: number): Promise<void> {
  const note = `${next} `.padEnd(NOTE_LENGTH, 'x')
  const path = `kill-${next}/${crypto.randomUUID()}.pdf`
  const ticket = new Blob([contentOf(ticketBytes(next), next)])
  const statements = [
    { sql: `DELETE FROM ${TICKETS}`, params: [] },
    nameTicket(path, next),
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
  ]
  const fileCopies = [
    { from: [NEW_TICKET], saved: [], to: path, filename: 'new.pdf' },
  ]
  await saveWithFiles(db, statements, {
    fileCopies,
    files: new NewTicket(ticket),
  })
  // This removes the file of the save before, because its row is gone.
  await cleanAttachments(db)
  const left = (await files.paths()).filter((name) => name.startsWith('kill-'))
  if (left.join() !== path)
    say('FAULT', `Save ${next} left these files: ${left.join()}`)
}

async function saveUntilTheEnd(
  db: ISqliteAdapter,
  version: number,
): Promise<never> {
  for (let next = version + 1; ; next++) {
    say('BEGIN', next)
    await save(db, next)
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
