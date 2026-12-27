// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MigrationRunner } from '@/shared/db/MigrationRunner'
import { migrations } from '@/shared/db/migrations'
import { destinationWithoutPlaceMigration } from '@/shared/db/migrations/012-destination-without-place'
import { AttachmentService } from '@/domains/booking/services/AttachmentService'
import { BackupService } from '@/domains/trip-data/services/backup-service'
import { ExportService } from '@/domains/trip-data/services/export-service'
import { ImportService } from '@/domains/trip-data/services/import-service'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import {
  openAppDatabase,
  readSampleFiles,
  type AppDatabase,
} from '@test/helpers/app-database'
import { saveFullSampleTrip, TRIP } from '@test/helpers/full-sample-trip'

const OLD_DATE = '2020-01-02T03:04:05.123Z'
const OLD_MIGRATIONS = migrations.filter(({ version }) => version < 12)

describe('A destination without a place', () => {
  let app: AppDatabase

  beforeEach(() =>
    vi
      .spyOn(AttachmentService.prototype, 'listAttachmentPaths')
      .mockResolvedValue([]),
  )
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const places = () =>
    app.db.execute(
      `SELECT name, lat, lng FROM destinations WHERE trip_id = '${TRIP}'
       ORDER BY sort_order`,
    )
  const dateOf = async () =>
    (
      await app.db.execute(`SELECT updated_at FROM trips WHERE id = '${TRIP}'`)
    )[0]['updated_at']
  const objects = () =>
    app.db.execute(
      `SELECT type, name FROM sqlite_master WHERE tbl_name = 'destinations'
       ORDER BY type, name`,
    )

  /** Gives the trip these destinations, as an older version stored them. */
  async function setPlaces(rows: ReadonlyArray<readonly [number, number]>) {
    await app.db.execute(`DELETE FROM destinations WHERE trip_id = '${TRIP}'`)
    for (const [index, [lat, lng]] of rows.entries()) {
      await app.db.execute(
        `INSERT INTO destinations (id, trip_id, name, lat, lng, sort_order)
         VALUES (?, '${TRIP}', ?, ?, ?, ?)`,
        [`place-${index}`, `Place ${index}`, lat, lng, index],
      )
    }
    await app.db.execute(`UPDATE trips SET updated_at = ?`, [OLD_DATE])
  }

  describe('in the database of an older version', () => {
    beforeEach(async () => {
      app = await openAppDatabase({ migrations: OLD_MIGRATIONS })
      await saveFullSampleTrip(app.db)
      await setPlaces([
        [0, 0],
        [38.7, -9.1],
        [0, 32.5],
      ])
    })
    const update = () => new MigrationRunner(app.db).run(migrations)

    it('loses 0, 0 and keeps each real place and each other row', async () => {
      const before = await app.tables()
      const names = await objects()
      await update()

      expect(await places()).toEqual([
        { name: 'Place 0', lat: null, lng: null },
        { name: 'Place 1', lat: 38.7, lng: -9.1 },
        { name: 'Place 2', lat: 0, lng: 32.5 },
      ])
      const after = await app.tables()
      expect({ ...after, destinations: [] }).toEqual({
        ...before,
        destinations: [],
      })
      expect(after['destinations']).toHaveLength(before['destinations'].length)
      expect(await objects()).toEqual(names)
      expect(await app.rowsWithoutParent()).toEqual({})
    })

    it('still sets the date of the trip with an edit', async () => {
      await update()
      expect(await dateOf()).toBe(OLD_DATE)
      await app.db.execute(`UPDATE destinations SET name = 'New name'`)
      expect(await dateOf()).not.toBe(OLD_DATE)
    })

    it('asks for a new route to a stop at 0, 0', async () => {
      await app.db.execute(
        `UPDATE items SET location_lat = 0, location_lng = 0 WHERE id = 'drop-bags'`,
      )
      await app.db.execute(`UPDATE routes SET stale = 0`)
      await update()
      const stale = await app.db.execute(
        `SELECT id FROM routes WHERE stale = 1`,
      )
      expect(stale).toEqual([{ id: 'route-2' }])
    })

    it('can run twice and back', async () => {
      await update()
      const after = await app.tables()
      await destinationWithoutPlaceMigration.up(app.db)
      expect(await app.tables()).toEqual(after)

      await destinationWithoutPlaceMigration.down(app.db)
      expect(await places()).toContainEqual({ name: 'Place 0', lat: 0, lng: 0 })
    })

    it('still deletes the destinations with the trip', async () => {
      await update()
      await app.db.execute(`DELETE FROM trips WHERE id = '${TRIP}'`)
      expect(await places()).toEqual([])
    })
  })

  it('matches a backup of an older version, so the restore asks nothing', async () => {
    app = await openAppDatabase({ migrations: OLD_MIGRATIONS })
    await saveFullSampleTrip(app.db)
    await setPlaces([[0, 0]])
    const files = {
      readAttachment: () => Promise.resolve(new Blob(['abc'])),
      writeAttachment: () => Promise.resolve(),
      deleteAttachment: () => Promise.resolve(),
      listAttachmentPaths: () => Promise.resolve([]),
    }
    const backup = new BackupService(app.db, files)
    const archive = await backup.create()
    await new MigrationRunner(app.db).run(migrations)

    const ask = vi.fn(() => false)
    expect(await backup.restore(archive, ask)).toBe('identical')

    await app.db.execute(`DELETE FROM trips WHERE id = '${TRIP}'`)
    await backup.restore(archive, ask)
    expect(await places()).toEqual([{ name: 'Place 0', lat: null, lng: null }])
    expect(ask).not.toHaveBeenCalled()
  })

  it.each([
    ['no coordinates', ''],
    ['0, 0', '    lat: 0\n    lng: 0\n'],
    ['empty coordinates', '    lat:\n    lng:\n'],
  ])(
    'imports from a trip file with %s, and exports without them',
    async (_name, lines) => {
      app = await openAppDatabase()
      const files = readSampleFiles()
      const text = files.get('trip.trkip') ?? ''
      const changed = text.replace(/ {4}lat: .*\n {4}lng: .*\n/, lines)
      expect(changed).not.toBe(text)
      const trips = new TripRepository(app.db)
      const result = await new ImportService(
        app.db,
        (slug) => trips.findWithEverything(slug),
        () => Promise.resolve(false),
      ).importTrip(files.set('trip.trkip', changed))
      expect(result.status).toBe('success')
      expect((await places())[0]).toMatchObject({ lat: null, lng: null })

      const { files: exported } = await new ExportService((slug) =>
        trips.findWithEverything(slug),
      ).exportTrip(TRIP)
      const lats = (new Map(exported).get('trip.trkip') ?? '').match(/lat:/g)
      expect(lats?.length ?? 0).toBe((text.match(/lat:/g)?.length ?? 0) - 1)
    },
  )

  it('refuses a trip file with a text as latitude', async () => {
    app = await openAppDatabase()
    const files = readSampleFiles()
    const text = files.get('trip.trkip') ?? ''
    const result = await new ImportService(
      app.db,
      () => Promise.resolve(null),
      () => Promise.resolve(false),
    ).importTrip(
      files.set(
        'trip.trkip',
        text.replace(/ {4}lat: .*\n/, '    lat: north\n'),
      ),
    )
    expect(JSON.stringify(result)).toContain(
      'The latitude of a destination must be a number.',
    )
  })
})
