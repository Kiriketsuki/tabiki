import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  PlanChangedError,
  PlanSnapshotRepository,
} from '@/domains/today/repositories/PlanSnapshotRepository'
import { QuickChangeService } from '@/domains/today/services/QuickChangeService'
import type { QuickChange } from '@/domains/today/services/QuickChangeService'
import { TestPlanService } from '@/domains/today/services/TestPlanService'
import { ItemRepository } from '@/domains/itinerary/repositories/ItemRepository'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import { device, sampleDevice } from '@test/helpers/backup-device'

const TRIP = 'portugal-sample'
const DATE = '2027-05-13'

const tramLater: QuickChange = {
  tripId: TRIP,
  date: DATE,
  label: 'Tram 30 min later',
  changed: [
    { id: 'tram-ride', time_start: '11:30', time_end: '12:10' },
    { id: 'lunch-alfama', time_start: '12:30', time_end: '13:30' },
  ],
}

let folder: string
let path: string
let phone: Awaited<ReturnType<typeof device>>

const changes = () =>
  new QuickChangeService(new PlanSnapshotRepository(phone.db))
const testPlan = () => new TestPlanService(new PlanSnapshotRepository(phone.db))
const items = () => new ItemRepository(phone.db)
/** The date of a trip changes with each edit, and an undo is an edit too. */
const plan = () => {
  const { trips, ...tables } = phone.records()
  return {
    ...tables,
    trips: trips.map((trip) => ({ ...trip, updated_at: '' })),
  }
}
const snapshots = () =>
  phone.sql.prepare('SELECT trip_id, kind FROM plan_snapshots').all()

async function stop(id: string): Promise<PersistedItem> {
  const found = await items().findById(id)
  if (!found) throw new Error(`No stop ${id}`)
  return found
}

async function edit(id: string, change: Partial<PersistedItem>): Promise<void> {
  await items().update({ ...(await stop(id)), ...change })
}

/** Closes the database and opens it again, as a restart of the app does. */
async function restart(): Promise<void> {
  phone.sql.close()
  phone = await device({ path })
}

/** SQLite then refuses one write, after the writes before it already ran. */
function failOn(event: string, condition: string): void {
  phone.sql.exec(`CREATE TRIGGER broken BEFORE ${event} WHEN ${condition}
    BEGIN SELECT RAISE(ABORT, 'The write failed.'); END`)
}

async function addedStop(): Promise<PersistedItem> {
  return {
    id: 'pharmacy-1',
    day_id: (await stop('tram-ride')).day_id,
    type: 'shopping',
    name: 'Pharmacy',
    time_start: '10:50',
    duration: 15,
    sort_order: 6,
  }
}

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'tabiki-undo-'))
  path = join(folder, 'trip.db')
  phone = await sampleDevice({ path })
})

afterEach(() => {
  phone.sql.close()
  rmSync(folder, { recursive: true, force: true })
})

describe('a quick change', () => {
  it('stores the new times of all stops and keeps every other field', async () => {
    const before = await stop('lunch-alfama')
    await changes().save(tramLater)

    expect(await stop('tram-ride')).toMatchObject({
      time_start: '11:30',
      time_end: '12:10',
    })
    expect(await stop('lunch-alfama')).toEqual({
      ...before,
      time_start: '12:30',
      time_end: '13:30',
    })
  })

  it.each([
    ['the second stop', 'UPDATE ON items', "NEW.id = 'lunch-alfama'"],
    ['the undo record', 'INSERT ON plan_snapshots', "NEW.kind = 'undo'"],
  ])(
    'leaves every stop as it was when the write of %s fails',
    async (_name, event, condition) => {
      const before = phone.records()
      failOn(event, condition)
      await expect(changes().save(tramLater)).rejects.toThrow(
        'The write failed.',
      )
      expect(phone.records()).toEqual(before)
      expect(snapshots()).toEqual([])
    },
  )

  it('explains a full phone when the Undo copy fails and keeps the plan', async () => {
    const before = phone.records()
    phone.sql.exec(`CREATE TRIGGER full BEFORE INSERT ON plan_snapshots
      WHEN NEW.kind = 'undo'
      BEGIN SELECT RAISE(ABORT, 'database or disk is full'); END`)
    await expect(changes().save(tramLater)).rejects.toThrow(
      'This phone is full',
    )
    expect(phone.records()).toEqual(before)
    expect(snapshots()).toEqual([])
  })

  it('keeps the old undo record when a later change fails', async () => {
    const before = plan()
    await changes().save(tramLater)
    failOn('UPDATE ON items', "NEW.id = 'aquarium'")
    await expect(
      changes().save({
        ...tramLater,
        label: 'Aquarium skipped',
        changed: [{ id: 'aquarium', skipped: true }],
      }),
    ).rejects.toThrow('The write failed.')
    expect(await changes().undo(TRIP, DATE)).toBe('undone')
    expect(plan()).toEqual(before)
  })

  it.each([
    ['a stop that the trip does not have', [{ id: 'nothing' }]],
    ['no stop', []],
  ])('refuses %s', async (_name, changed) => {
    const before = plan()
    await expect(changes().save({ ...tramLater, changed })).rejects.toThrow(
      RangeError,
    )
    expect(plan()).toEqual(before)
  })

  it('refuses a stop of another trip', async () => {
    await expect(
      changes().save({ ...tramLater, tripId: 'second' }),
    ).rejects.toThrow(RangeError)
  })
})

describe('undo', () => {
  it('takes back the moved stop and all stops that moved with it, after a restart', async () => {
    const before = plan()
    await changes().save(tramLater)
    await restart()

    expect(await changes().lastChange(TRIP, DATE)).toBe('Tram 30 min later')
    expect(await changes().undo(TRIP, DATE)).toBe('undone')
    expect(plan()).toEqual(before)
  })

  it('takes back a skipped stop', async () => {
    const before = await stop('tram-ride')
    const skip = { id: 'tram-ride', skipped: true }
    await changes().save({ ...tramLater, label: 'Skipped', changed: [skip] })
    expect(await stop('tram-ride')).toMatchObject({ skipped: true })

    expect(await changes().undo(TRIP, DATE)).toBe('undone')
    expect(await stop('tram-ride')).toEqual(before)
  })

  it('takes back an added stop and the stops that moved for it', async () => {
    const before = plan()
    const added = [await addedStop()]
    await changes().save({ ...tramLater, label: 'Pharmacy added', added })
    expect(await stop('pharmacy-1')).toMatchObject({ name: 'Pharmacy' })

    expect(await changes().undo(TRIP, DATE)).toBe('undone')
    expect(plan()).toEqual(before)
  })

  it('removes the field when the planner puts a skipped stop back', async () => {
    const before = await stop('tram-ride')
    const skip = (skipped: boolean) =>
      changes().save({ ...tramLater, changed: [{ id: 'tram-ride', skipped }] })
    await skip(true)
    await skip(false)
    expect(await stop('tram-ride')).toEqual(before)
    expect(await stop('tram-ride')).not.toHaveProperty('skipped')
  })

  it('goes back one step only', async () => {
    await changes().save(tramLater)
    const afterFirst = plan()
    await changes().save({
      ...tramLater,
      label: 'Aquarium skipped',
      changed: [{ id: 'aquarium', skipped: true }],
    })
    expect(await changes().undo(TRIP, DATE)).toBe('undone')
    expect(plan()).toEqual(afterFirst)
    expect(await changes().undo(TRIP, DATE)).toBe('none')
    expect(plan()).toEqual(afterFirst)
  })

  it.each([
    ['a new time', () => edit('lunch-alfama', { time_start: '12:45' })],
    ['a new name', () => edit('lunch-alfama', { name: 'Soup' })],
    ['a new unknown field', () => edit('tram-ride', { note: 'Sit left' })],
    ['a deleted stop', () => items().delete('lunch-alfama')],
  ])('refuses after an edit in the plan: %s', async (_name, change) => {
    await changes().save(tramLater)
    await change()
    const edited = plan()
    expect(await changes().undo(TRIP, DATE)).toBe('changed')
    expect(plan()).toEqual(edited)
  })

  it('refuses when someone edited the added stop', async () => {
    const added = [await addedStop()]
    await changes().save({ ...tramLater, added })
    await edit('pharmacy-1', { name: 'Pharmacy, buy plasters' })
    expect(await changes().undo(TRIP, DATE)).toBe('changed')
    expect(await stop('pharmacy-1')).toBeDefined()
  })

  it('works after an edit of another stop, and keeps that edit', async () => {
    await changes().save(tramLater)
    await edit('tile-shop', { name: 'Buy tiles and a postcard' })
    expect(await changes().undo(TRIP, DATE)).toBe('undone')
    expect((await stop('tile-shop')).name).toBe('Buy tiles and a postcard')
    expect((await stop('tram-ride')).time_start).toBe('11:00')
  })

  it('ends with the day of the trip', async () => {
    await changes().save(tramLater)
    expect(await changes().lastChange(TRIP, '2027-05-14')).toBeUndefined()
    expect(await changes().undo(TRIP, '2027-05-14')).toBe('none')
    expect((await stop('tram-ride')).time_start).toBe('11:30')
  })

  it('leaves every stop changed when the undo fails in the middle', async () => {
    await changes().save(tramLater)
    const changed = plan()
    failOn('UPDATE ON items', "NEW.id = 'lunch-alfama'")
    await expect(changes().undo(TRIP, DATE)).rejects.toThrow(
      'The write failed.',
    )
    expect(plan()).toEqual(changed)
    phone.sql.exec('DROP TRIGGER broken')
    expect(await changes().undo(TRIP, DATE)).toBe('undone')
  })
})

describe('the plan before a test day', () => {
  const start = () => testPlan().start(TRIP, 'Day 4', DATE)

  it('comes back after quick changes, plan edits and a restart', async () => {
    const before = plan()
    expect(await start()).toBe('saved')
    await changes().save({ ...tramLater, added: [await addedStop()] })
    await edit('castle', { name: 'Castle, closed today' })
    await items().delete('drop-bags')
    await restart()

    expect(await testPlan().saved(TRIP)).toEqual({ label: 'Day 4', date: DATE })
    expect(await testPlan().putBack(TRIP)).toBe('restored')
    expect(plan()).toEqual(before)
    expect(snapshots()).toEqual([])
  })

  it('keeps the changes when the planner wants them', async () => {
    await start()
    await changes().save(tramLater)
    const changed = plan()
    await testPlan().keepChanges(TRIP)
    expect(plan()).toEqual(changed)
    expect(await testPlan().saved(TRIP)).toBeUndefined()
    expect(await testPlan().putBack(TRIP)).toBe('none')
  })

  it('stays when a second test starts before the planner answered', async () => {
    const before = plan()
    await start()
    await changes().save(tramLater)
    expect(await start()).toBe('already-saved')
    await testPlan().putBack(TRIP)
    expect(plan()).toEqual(before)
  })

  it('changes nothing when the restore fails in the middle', async () => {
    await start()
    await changes().save(tramLater)
    const changed = plan()
    failOn('UPDATE ON items', "NEW.id = 'lunch-alfama'")
    await expect(testPlan().putBack(TRIP)).rejects.toThrow('The write failed.')
    expect(plan()).toEqual(changed)
    expect(await testPlan().saved(TRIP)).toBeDefined()
  })

  it('refuses when a day of the saved plan is gone', async () => {
    await start()
    phone.sql.exec("DELETE FROM days WHERE date = '2027-05-16'")
    const changed = plan()
    expect(await testPlan().putBack(TRIP)).toBe('day-missing')
    expect(plan()).toEqual(changed)
  })

  it('asks for a new route when a stop gets its old place back', async () => {
    await start()
    phone.sql.exec('UPDATE routes SET stale = 0')
    await edit('arrive-lisbon', {
      location: { name: 'Porto Airport', lat: 41.2481, lng: -8.6814 },
    })
    await testPlan().putBack(TRIP)
    expect(phone.sql.prepare('SELECT stale FROM routes').all()).toEqual([
      { stale: 1 },
    ])
  })

  it('takes the last change of a real day out of reach during the test', async () => {
    await changes().save(tramLater)
    await testPlan().start(TRIP, 'Portugal', DATE)
    expect(await changes().lastChange(TRIP, DATE)).toBeUndefined()
    expect(await changes().undo(TRIP, DATE)).toBe('none')
  })

  it('waits for an answer after a restart, but only when the plan changed', async () => {
    await testPlan().start(TRIP, 'Portugal', DATE)
    await changes().save(tramLater)
    expect(await testPlan().waiting(TRIP)).toEqual([])
    await restart()
    expect(await testPlan().waiting()).toEqual([
      { tripId: TRIP, name: 'Portugal' },
    ])
    await changes().undo(TRIP, DATE)
    expect(await testPlan().waiting()).toEqual([])
    expect(snapshots()).toEqual([])
  })

  it('leaves no undo of the test for the real day', async () => {
    await testPlan().start(TRIP, 'Portugal', DATE)
    await changes().save(tramLater)
    await testPlan().keepChanges(TRIP)
    expect(await changes().lastChange(TRIP, DATE)).toBeUndefined()
    expect((await stop('tram-ride')).time_start).toBe('11:30')
  })

  it('does not touch another trip', async () => {
    phone.sql
      .exec(`INSERT INTO days (id, trip_id, format_version, date, day_number)
        VALUES ('other-day', 'second', '1.0', '2027-05-10', 1);
      INSERT INTO items (id, day_id, type, name, sort_order)
        VALUES ('other-stop', 'other-day', 'activity', 'Walk', 0)`)
    await start()
    await testPlan().putBack(TRIP)
    expect((await stop('other-stop')).name).toBe('Walk')
  })
})

describe('an edit in another tab, right before the write', () => {
  const NEW_NAME = 'Edited in another tab'

  /** The other tab writes after this tab read the stops. */
  class SlowTab extends PlanSnapshotRepository {
    override async stopsOfTrip(tripId: string) {
      const stops = await super.stopsOfTrip(tripId)
      await edit('lunch-alfama', { name: NEW_NAME })
      return stops
    }
  }
  const slowTab = () => new SlowTab(phone.db)

  it('stops a quick change', async () => {
    await expect(
      new QuickChangeService(slowTab()).save(tramLater),
    ).rejects.toThrow(PlanChangedError)
    expect((await stop('tram-ride')).time_start).toBe('11:00')
    expect((await stop('lunch-alfama')).name).toBe(NEW_NAME)
    expect(snapshots()).toEqual([])
  })

  it('stops an undo', async () => {
    await changes().save(tramLater)
    const undo = new QuickChangeService(slowTab()).undo(TRIP, DATE)
    expect(await undo).toBe('changed')
    expect((await stop('tram-ride')).time_start).toBe('11:30')
    expect((await stop('lunch-alfama')).name).toBe(NEW_NAME)
  })

  it('stops the restore after a test', async () => {
    await testPlan().start(TRIP, 'Day 4', DATE)
    await changes().save(tramLater)
    await expect(new TestPlanService(slowTab()).putBack(TRIP)).rejects.toThrow(
      PlanChangedError,
    )
    expect((await stop('tram-ride')).time_start).toBe('11:30')
    expect(await testPlan().saved(TRIP)).toBeDefined()
  })
})

describe('the records of undo and of the test', () => {
  it('stay out of a backup', async () => {
    const before = await phone.backup.create()
    await testPlan().start(TRIP, 'Secret label', DATE)
    const after = await phone.backup.create()
    expect(after.length).toBe(before.length)
  })

  it('go with the trip', async () => {
    await testPlan().start(TRIP, 'Day 4', DATE)
    await changes().save(tramLater)
    expect(snapshots()).toHaveLength(2)
    phone.sql.exec(`DELETE FROM trips WHERE id = '${TRIP}'`)
    expect(snapshots()).toEqual([])
  })
})
