// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SqliteAdapterRow } from '@/shared/db/SqliteAdapter'
import { ItemRepository } from '@/domains/itinerary/repositories/ItemRepository'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { BackupService } from '@/domains/trip-data/services/backup-service'
import {
  openAppDatabase,
  readDatabaseFile,
  type AppDatabase,
} from '@test/helpers/app-database'
import {
  OTHER_TRIP,
  saveFullSampleTrip,
  TRIP,
} from '@test/helpers/full-sample-trip'

// The restore runs through the real adapter, so the rules of the database are on.

type Tables = Record<string, SqliteAdapterRow[]>

/** Attachments live outside the database, so a map takes the place of the files. */
function backupService(app: AppDatabase): BackupService {
  const files = new Map([
    ['sample-flight-out/ticket.pdf', new Blob(['abc'])],
    ['other-booking/a.png', new Blob(['def'])],
  ])
  return new BackupService(app.db, {
    listAttachmentPaths: () => Promise.resolve([...files.keys()]),
    readAttachment: (path) => {
      const file = files.get(path)
      return file
        ? Promise.resolve(file)
        : Promise.reject(new DOMException('Missing file', 'NotFoundError'))
    },
    writeAttachment: (path, file) => {
      files.set(path, file)
      return Promise.resolve()
    },
    deleteAttachment: (path) => {
      files.delete(path)
      return Promise.resolve()
    },
  })
}

async function editTrip(app: AppDatabase): Promise<void> {
  await new ItemRepository(app.db).delete('metro-to-hotel')
  await app.db.executeBatch([
    { sql: `UPDATE trips SET name = 'Edited' WHERE id = '${TRIP}'` },
    { sql: `UPDATE bookings SET notes = 'Edited' WHERE trip_id = '${TRIP}'` },
    { sql: `UPDATE budget_plans SET total_amount = 1 WHERE id = 'plan'` },
    { sql: `DELETE FROM pins WHERE id = 'trip-pin'` },
  ])
}

describe('A restore with the rules of the database on', () => {
  let app: AppDatabase
  let backup: BackupService
  let archive: Uint8Array
  let saved: Tables
  let edited: Tables

  beforeEach(async () => {
    app = await openAppDatabase()
    await saveFullSampleTrip(app.db)
    backup = backupService(app)
    saved = await app.tables()
    archive = await backup.create()
    await editTrip(app)
    edited = await app.tables()
    app.storage.commits = []
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('puts each row of the backup back over a trip', async () => {
    expect(await backup.restore(archive, () => true)).toBe(1)

    expect(await app.tables()).toEqual(saved)
    expect(await app.rowsWithoutParent()).toEqual({})
  })

  it('changes nothing when the user keeps the trip', async () => {
    expect(await backup.restore(archive, () => false)).toBe(0)

    expect(await app.tables()).toEqual(edited)
  })

  it('brings a deleted trip back and keeps the edited one', async () => {
    await new TripRepository(app.db).delete(OTHER_TRIP)
    expect(await app.rowsWithoutParent()).toEqual({})

    expect(await backup.restore(archive, () => false)).toBe(1)

    expect(await app.tables()).toEqual(edited)
  })

  it('changes nothing when a statement in the middle fails', async () => {
    await app.db.execute(
      `CREATE TRIGGER fail BEFORE INSERT ON budget_categories
       BEGIN SELECT RAISE(ABORT, 'No space'); END`,
    )
    await expect(backup.restore(archive, () => true)).rejects.toThrow(
      'No space',
    )

    expect(await app.tables()).toEqual(edited)
    expect(await app.rowsWithoutParent()).toEqual({})
  })

  it('changes nothing when the browser refuses the write', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    app.storage.failCommit = (written) => written.length > 0
    await expect(backup.restore(archive, () => true)).rejects.toThrow()
    app.storage.failCommit = () => false

    expect(await app.tables()).toEqual(edited)
  })

  it('leaves the old or the new trip when the page dies at any point', async () => {
    await backup.restore(archive, () => true)
    const states = app.storage.commits

    expect(states).toHaveLength(1)
    const next = await openAppDatabase({ state: states[0] })
    expect(await next.tables()).toEqual(saved)
  })
})

describe('A backup of a database that an older version made', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('restores to an empty device with the pins on their days', async () => {
    const old = await openAppDatabase({
      state: readDatabaseFile('version-6-rows-left-behind.db.gz'),
    })
    const expected = await old.tables()
    const archive = await backupService(old).create()

    const target = await openAppDatabase()
    await backupService(target).restore(archive, () => false)
    expect(await target.tables()).toEqual(expected)
  })

  it('is identical when the same backup comes twice', async () => {
    const old = await openAppDatabase()
    await saveFullSampleTrip(old.db)
    // Older versions kept a second copy of the tags and the budget here.
    await old.db.execute('UPDATE trips SET extra_fields = ? WHERE id = ?', [
      JSON.stringify({ tags: ['sample'], budget: { total_amount: 1 } }),
      TRIP,
    ])
    const archive = await backupService(old).create()

    const target = await openAppDatabase()
    const restore = backupService(target)
    expect(await restore.restore(archive, () => false)).toBe(2)
    const ask = vi.fn(() => false)
    expect(await restore.restore(archive, ask)).toBe('identical')
    expect(ask).not.toHaveBeenCalled()
  })
})
