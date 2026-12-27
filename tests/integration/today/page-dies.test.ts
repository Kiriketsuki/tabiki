// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PlanSnapshotRepository } from '@/domains/today/repositories/PlanSnapshotRepository'
import { QuickChangeService } from '@/domains/today/services/QuickChangeService'
import { openAppDatabase } from '@test/helpers/app-database'
import type { AppDatabase } from '@test/helpers/app-database'
import { saveFullSampleTrip, TRIP } from '@test/helpers/full-sample-trip'

const DATE = '2027-05-13'
const changesOf = ({ db }: AppDatabase) =>
  new QuickChangeService(new PlanSnapshotRepository(db))

/** Opens the database in each state that the page can leave behind. */
async function tablesAfterEachCommit(app: AppDatabase) {
  const result = []
  for (const state of app.storage.commits) {
    result.push(await (await openAppDatabase({ state })).tables())
  }
  return result
}

describe('the page dies during a quick change', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('holds the whole change with its undo record, or nothing of it', async () => {
    const first = await openAppDatabase()
    await saveFullSampleTrip(first.db)
    const before = await first.tables()

    const saving = await openAppDatabase({ state: first.storage.state })
    await changesOf(saving).save({
      tripId: TRIP,
      date: DATE,
      label: 'Tram 30 min later',
      changed: [
        { id: 'tram-ride', time_start: '11:30', time_end: '12:10' },
        { id: 'lunch-alfama', time_start: '12:30', time_end: '13:30' },
      ],
    })
    const changed = await saving.tables()
    expect(changed['plan_snapshots']).toHaveLength(1)
    const saveStates = await tablesAfterEachCommit(saving)
    expect(saveStates.length).toBeGreaterThan(0)
    for (const tables of saveStates) {
      expect([before, changed]).toContainEqual(tables)
    }

    const undoing = await openAppDatabase({ state: saving.storage.state })
    expect(await changesOf(undoing).undo(TRIP, DATE)).toBe('undone')
    expect(await undoing.tables()).toEqual(before)
    const undoStates = await tablesAfterEachCommit(undoing)
    expect(undoStates.length).toBeGreaterThan(0)
    for (const tables of undoStates) {
      expect([before, changed]).toContainEqual(tables)
    }
  })
})
