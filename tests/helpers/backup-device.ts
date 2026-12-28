import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { readdirSync, readFileSync } from 'node:fs'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { digest } from '@/domains/trip-data/adapters/backup-archive'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { MigrationRunner } from '@/shared/db/MigrationRunner'
import { migrations } from '@/shared/db/migrations'
import { ImportService } from '@/domains/trip-data/services/import-service'
import { BackupService } from '@/domains/trip-data/services/backup-service'

interface DeviceOptions {
  /** A file keeps the data, so that a test can close it and open it again. */
  readonly path?: string
}

/** Keep the rest of a sample backup intact when a test changes one record. */
export async function changeBackup<T>(
  archive: Uint8Array,
  name: string,
  change: (data: T) => void,
) {
  const files = unzipSync(archive)
  const data = JSON.parse(strFromU8(files[name]))
  change(data)
  files[name] = strToU8(JSON.stringify(data))
  const manifest = JSON.parse(strFromU8(files['manifest.json']))
  manifest.checksums[name] = await digest(files[name])
  files['manifest.json'] = strToU8(JSON.stringify(manifest))
  return zipSync(files, { level: 0 })
}

export const wrongDate = (archive: Uint8Array) =>
  changeBackup<{ trip: { start_date: string } }>(
    archive,
    'portugal-sample.trkip/records.json',
    (data) => {
      data.trip.start_date = 'soon'
    },
  )

export async function device({ path = ':memory:' }: DeviceOptions = {}) {
  // The same rule as in SqliteAdapter.init.
  const sql = new DatabaseSync(path, {
    enableForeignKeyConstraints: true,
  })
  // One transaction at a time, as the lock of the browser does for all windows.
  let queue: Promise<unknown> = Promise.resolve()
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const turn = queue.then(work, work)
    queue = turn.catch(() => {})
    return turn
  }
  const run = (query: string, params: unknown[] = []) =>
    Promise.resolve(sql.prepare(query).all(...(params as SQLInputValue[])))
  const db: ISqliteAdapter = {
    async init() {},
    getDatabase() {
      throw new Error('Use the adapter')
    },
    execute(query, params) {
      return inTurn(async () => run(query, params))
    },
    executeBatch(statements, check) {
      return inTurn(async () => {
        sql.exec('BEGIN')
        try {
          await check?.({
            execute: async (query, params) => run(query, params),
          })
          for (const { sql: query, params } of statements)
            await run(query, params)
          sql.exec('COMMIT')
        } catch (error) {
          sql.exec('ROLLBACK')
          throw error
        }
      })
    },
  }
  await new MigrationRunner(db).run(migrations)
  const files = new Map<string, Blob>()
  const backup = new BackupService(db, {
    listAttachmentPaths: () => Promise.resolve([...files.keys()]),
    readAttachment(path) {
      const file = files.get(path)
      if (!file) throw new DOMException('Missing file', 'NotFoundError')
      return Promise.resolve(file)
    },
    writeAttachment(path, blob) {
      if (files.has(path)) throw new Error('File exists')
      files.set(path, blob)
      return Promise.resolve()
    },
    deleteAttachment(path) {
      files.delete(path)
      return Promise.resolve()
    },
  })
  function records(allTables = false) {
    // Step 9 of the share link design puts the links into the backup. A followed
    // trip never goes there.
    const tables = sql
      .prepare(
        allTables
          ? "SELECT name FROM sqlite_master WHERE type='table'"
          : "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT GLOB '_*' AND name NOT IN ('plan_snapshots', 'shares', 'followed_trips')",
      )
      .all()
    return Object.fromEntries(
      tables.map(({ name }) => [
        String(name),
        sql.prepare(`SELECT * FROM ${String(name)} ORDER BY 1,2`).all(),
      ]),
    )
  }
  async function snapshot({ allTables = false } = {}) {
    const bytes = await Promise.all(
      [...files].map(async ([path, file]) => [
        path,
        new Uint8Array(await file.arrayBuffer()),
      ]),
    )
    return { records: records(allTables), files: Object.fromEntries(bytes) }
  }
  return { db, sql, files, backup, snapshot, records }
}

export async function sampleDevice(options?: DeviceOptions) {
  const source = await device(options)
  const folder = 'tests/fixtures/portugal-sample'
  const input = new Map(
    readdirSync(folder)
      .filter((name) => name.endsWith('.trkip'))
      .map((name) => [name, readFileSync(`${folder}/${name}`, 'utf8')]),
  )
  const result = await new ImportService(
    source.db,
    () => Promise.resolve(null),
    () => Promise.resolve(false),
  ).importTrip(input)
  if (result.status !== 'success') throw new Error(JSON.stringify(result))
  source.sql.exec(`
    UPDATE trips SET extra_fields='{"sample":true}';
    UPDATE destinations SET extra_fields='{"sample":true}';
    UPDATE days SET extra_fields='{"sample":true}', body='Sample day';
    UPDATE items SET extra_fields='{"sample":true}', location_address='Lisbon', location_place_id='airport' WHERE id='arrive-lisbon';
    UPDATE bookings SET notes='Sample note';
    INSERT INTO trip_tags VALUES ('portugal-sample','sample');
    INSERT INTO booking_attachments VALUES ('file','sample-flight-out','document','ticket.pdf','application/pdf','sample-flight-out/ticket.pdf','sample-flight-out/thumb.png',3,'2027-01-01');
    INSERT INTO pins SELECT 'pin',trip_id,'poi',id,2,38.7742,-9.1342,'Airport','Lisbon','airport','{"fsq_id":"airport","name":"Airport","categories":[],"fetched_at":"2027-01-01"}','2027-01-01','2027-01-02' FROM days WHERE day_number=1;
    INSERT INTO routes SELECT 'route',trip_id,'arrive-lisbon','metro-to-hotel',id,id,'walk',1,125,90,'{"type":"LineString","coordinates":[[-9,38],[-9,39]]}','ors',0,1,'2027-01-01','2027-01-02' FROM days WHERE day_number=1;
    INSERT INTO budget_plans VALUES ('plan','portugal-sample','SGD',2500,'2027-01-01','2027-01-02');
    INSERT INTO budget_categories VALUES ('cat','plan','hotels',700,'EUR');
    INSERT INTO booking_budget_overrides VALUES ('sample-flight-out',1,'misc','2027-01-02');
    INSERT INTO exchange_rate_cache VALUES ('EUR','SGD',1.45,'2027-01-02');
    INSERT INTO trips SELECT 'second',format_version,name,start_date,end_date,home_currency,status,body,NULL,created_at,updated_at FROM trips;
  `)
  source.files.set(
    'sample-flight-out/ticket.pdf',
    new Blob([new Uint8Array([0, 128, 255])]),
  )
  source.files.set('sample-flight-out/thumb.png', new Blob(['thumbnail']))
  return source
}
