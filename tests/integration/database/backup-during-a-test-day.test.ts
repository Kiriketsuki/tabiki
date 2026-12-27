// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import { PlanSnapshotRepository } from '@/domains/today/repositories/PlanSnapshotRepository'
import { TestPlanService } from '@/domains/today/services/TestPlanService'
import { BackupRepository } from '@/domains/trip-data/repositories/BackupRepository'
import { BackupService } from '@/domains/trip-data/services/backup-service'
import { TestDayOpenError } from '@/domains/trip-data/services/test-day-open-error'
import { openAppDatabase, type AppDatabase } from '@test/helpers/app-database'
import {
  OTHER_TRIP,
  saveFullSampleTrip,
  TRIP,
} from '@test/helpers/full-sample-trip'

describe('A backup while a test day is open', () => {
  let app: AppDatabase
  let backup: BackupService
  let testDay: TestPlanService

  beforeEach(async () => {
    app = await openAppDatabase()
    await saveFullSampleTrip(app.db)
    await setTime('05:55')
    testDay = new TestPlanService(new PlanSnapshotRepository(app.db))
    backup = new BackupService(app.db, {
      readAttachment: () => Promise.resolve(new Blob(['abc'])),
      writeAttachment: () => Promise.resolve(),
      deleteAttachment: () => Promise.resolve(),
      listAttachmentPaths: () => Promise.resolve([]),
    })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const setTime = (time: string) =>
    app.db.execute(
      `UPDATE items SET time_start = '${time}' WHERE id = 'arrive-lisbon'`,
    )
  const start = () => testDay.start(TRIP, 'Portugal', '2027-05-10')
  const textOf = (archive: Uint8Array) =>
    strFromU8(unzipSync(archive)[`${TRIP}.trkip/records.json`])

  it('stops when the test changed the plan, and names the trip', async () => {
    await start()
    await setTime('23:11')
    const [{ name }] = await app.db.execute(
      `SELECT name FROM trips WHERE id = '${TRIP}'`,
    )
    await expect(backup.create()).rejects.toThrow(TestDayOpenError)
    await expect(backup.create()).rejects.toThrow(String(name))
    await expect(backup.createForTrip(TRIP)).rejects.toThrow(TestDayOpenError)
  })

  it.each([
    ['putBack', '05:55'],
    ['keepChanges', '23:11'],
  ] as const)('works after %s, with the time %s', async (answer, time) => {
    await start()
    await setTime('23:11')
    await testDay[answer](TRIP)
    expect(textOf(await backup.create())).toContain(time)
  })

  it('works during a test without a change', async () => {
    await start()
    expect(textOf(await backup.create())).toContain('05:55')
  })

  it('still saves another trip on its own', async () => {
    await start()
    await setTime('23:11')
    await expect(backup.createForTrip(OTHER_TRIP)).resolves.toBeDefined()
  })

  it('stops when another window ends the test during the read', async () => {
    await start()
    await setTime('23:11')
    const read = BackupRepository.prototype.readTrips
    vi.spyOn(BackupRepository.prototype, 'readTrips').mockImplementationOnce(
      async function (this: BackupRepository, ...given) {
        const trips = await read.apply(this, given)
        await testDay.putBack(TRIP)
        return trips
      },
    )
    await expect(backup.create()).rejects.toThrow(TestDayOpenError)
    expect(textOf(await backup.create())).toContain('05:55')
  })
})
