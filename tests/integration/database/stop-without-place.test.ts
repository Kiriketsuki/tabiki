// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AttachmentService } from '@/domains/booking/services/AttachmentService'
import { ItemRepository } from '@/domains/itinerary/repositories/ItemRepository'
import { RouteRepository } from '@/domains/route/repositories/RouteRepository'
import { PlanSnapshotRepository } from '@/domains/today/repositories/PlanSnapshotRepository'
import { TestPlanService } from '@/domains/today/services/TestPlanService'
import { BackupService } from '@/domains/trip-data/services/backup-service'
import { ExportService } from '@/domains/trip-data/services/export-service'
import { ImportService } from '@/domains/trip-data/services/import-service'
import { computeMergePlan } from '@/domains/trip-data/services/merge-service'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { openAppDatabase, type AppDatabase } from '@test/helpers/app-database'
import { saveFullSampleTrip, TRIP } from '@test/helpers/full-sample-trip'

const STOP = 'drop-bags'

describe('A stop at 0, 0 in the database of an older version', () => {
  let app: AppDatabase

  beforeEach(async () => {
    vi.spyOn(
      AttachmentService.prototype,
      'listAttachmentPaths',
    ).mockResolvedValue([])
    app = await openAppDatabase()
    await saveFullSampleTrip(app.db)
    await setPlace(0, 0)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const setPlace = (lat: number, lng: number) =>
    app.db.execute(
      `UPDATE items SET location_name = 'Hotel', location_address = 'Rua 1',
         location_lat = ?, location_lng = ? WHERE id = '${STOP}'`,
      [lat, lng],
    )
  const readStop = async () => {
    const stop = await new ItemRepository(app.db).findById(STOP)
    if (!stop) throw new Error('The stop is gone.')
    return stop
  }
  const exportTrip = async () => {
    const trips = new TripRepository(app.db)
    const { files } = await new ExportService((slug) =>
      trips.findWithEverything(slug),
    ).exportTrip(TRIP)
    return new Map(files)
  }
  const backupOf = () =>
    new BackupService(app.db, {
      readAttachment: () => Promise.resolve(new Blob(['abc'])),
      writeAttachment: () => Promise.resolve(),
      deleteAttachment: () => Promise.resolve(),
      listAttachmentPaths: () => Promise.resolve([]),
    })

  it('has a name and an address, and no coordinates', async () => {
    expect((await readStop()).location).toEqual({
      name: 'Hotel',
      address: 'Rua 1',
    })
  })

  it('goes into a trip file without coordinates', async () => {
    const text = [...(await exportTrip()).values()].join()
    expect(text).toContain('Rua 1')
    expect(text).not.toMatch(/\b(lat|lng): 0$/m)
  })

  it('keeps a place on the equator', async () => {
    await setPlace(0, 32.5)
    expect((await readStop()).location).toMatchObject({ lat: 0, lng: 32.5 })
    expect([...(await exportTrip()).values()].join()).toMatch(/lng: 32.5/)
  })

  it('loses 0, 0 in the database with the next save', async () => {
    const stop = await readStop()
    await new ItemRepository(app.db).update({ ...stop, name: 'New name' })
    const rows = await app.db.execute(
      `SELECT location_lat, location_lng FROM items WHERE id = '${STOP}'`,
    )
    expect(rows).toEqual([{ location_lat: null, location_lng: null }])
  })

  it('takes the place that a route lookup finds', async () => {
    const stop = await readStop()
    const routes = new RouteRepository(app.db)
    const route = await routes.findById('route-2')
    const location = { name: 'Hotel', address: 'Rua 1', lat: 38.7, lng: -9.1 }
    await routes.saveComputed('route-2', route, [stop], [{ ...stop, location }])
    expect((await readStop()).location).toMatchObject({ lat: 38.7, lng: -9.1 })
  })

  it('is no change when the person imports the older trip file again', async () => {
    const trips = new TripRepository(app.db)
    const files = await exportTrip()
    const older = new Map(
      [...files].map(([name, text]) => [
        name,
        text.replace(
          /^( +)address: ['"]?Rua 1['"]?$/m,
          '$&\n$1lat: 0\n$1lng: 0',
        ),
      ]),
    )
    expect(older).not.toEqual(files)
    const result = await new ImportService(
      app.db,
      (slug) => trips.findWithEverything(slug),
      () => Promise.resolve(true),
    ).importTrip(older)
    if (result.status !== 'conflict') throw new Error(JSON.stringify(result))
    const plan = computeMergePlan(result.incoming, result.existing)
    expect(plan.conflictingDays).toEqual([])
  })

  it('matches a backup that holds 0, 0', async () => {
    // An older version writes the row as it is.
    vi.spyOn(TripRepository.prototype, 'findWithEverything').mockImplementation(
      async (slug) => {
        vi.mocked(TripRepository.prototype.findWithEverything).mockRestore()
        const trip = await new TripRepository(app.db).findWithEverything(slug)
        return (
          trip && {
            ...trip,
            items: trip.items.map((item) =>
              item.id === STOP && item.location
                ? { ...item, location: { ...item.location, lat: 0, lng: 0 } }
                : item,
            ),
          }
        )
      },
    )
    const archive = await backupOf().createForTrip(TRIP)
    const ask = vi.fn(() => false)
    expect(await backupOf().restore(archive, ask)).toBe('identical')
    expect(ask).not.toHaveBeenCalled()
  })

  it('does not look changed after a test day of an older version', async () => {
    const plans = new PlanSnapshotRepository(app.db)
    const testDay = new TestPlanService(plans)
    await testDay.start(TRIP, 'Portugal', '2027-05-10')
    const [row] = await app.db.execute(
      `SELECT stops_before FROM plan_snapshots`,
    )
    const saved = JSON.parse(String(row['stops_before'])) as {
      stops: Array<{ id: string; location?: object }>
    }
    const stops = saved.stops.map((stop) =>
      stop.id === STOP
        ? { ...stop, location: { ...stop.location, lat: 0, lng: 0 } }
        : stop,
    )
    await app.db.execute(`UPDATE plan_snapshots SET stops_before = ?`, [
      JSON.stringify({ ...saved, stops }),
    ])
    expect(await testDay.waiting()).toEqual([])
  })
})
