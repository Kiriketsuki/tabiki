import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PlanSnapshotRepository } from '../repositories/PlanSnapshotRepository'
import { withRealTimes } from '../real-times'
import { areSameStops, isSamePlace, isSameStop } from '../same-stop'

/** `day-missing`: a stop has no day to return to, so nothing changed. */
export type PutBackResult = 'restored' | 'day-missing' | 'none'

/** Keeps the real plan safe during a test day. Section 6 of the F6.2 design. */
export class TestPlanService {
  constructor(private readonly plans: PlanSnapshotRepository) {}

  /**
   * Saves all stops of the trip. An older saved plan stays, because the planner
   * did not answer yet whether that plan comes back. The last change of a real
   * day goes away, so that nobody takes it back during the test.
   */
  async start(
    tripId: string,
    label: string,
    date: string,
  ): Promise<'saved' | 'already-saved'> {
    if (await this.plans.find(tripId, 'test')) return 'already-saved'
    const before = {
      stops: await this.plans.stopsOfTrip(tripId),
      links: await this.plans.linksOfTrip(tripId),
    }
    await this.plans.write({
      saveSnapshot: { tripId, kind: 'test', label, date, before, after: [] },
      dropSnapshots: { tripId, kinds: ['undo'] },
    })
    return 'saved'
  }

  /** The test whose changes still wait for an answer. */
  async saved(
    tripId: string,
  ): Promise<{ readonly label: string; readonly date: string } | undefined> {
    const snapshot = await this.plans.find(tripId, 'test')
    return snapshot ? { label: snapshot.label, date: snapshot.date } : undefined
  }

  /**
   * The trips whose plan changed during a test that is over. A test without a
   * change needs no answer, so its saved plan goes away.
   */
  async waiting(
    runningTripId?: string,
  ): Promise<
    ReadonlyArray<{ readonly tripId: string; readonly name: string }>
  > {
    const waiting = []
    for (const tripId of await this.plans.tripsWith('test')) {
      if (tripId === runningTripId) continue
      const snapshot = await this.plans.find(tripId, 'test')
      const stops = await this.plans.stopsOfTrip(tripId)
      if (!snapshot) continue
      if (areSameStops(stops, snapshot.before.stops)) {
        await this.keepChanges(tripId)
      } else waiting.push({ tripId, name: snapshot.label })
    }
    return waiting
  }

  /** Also removes the plan edits that the planner made during the test. */
  async putBack(tripId: string): Promise<PutBackResult> {
    const snapshot = await this.plans.find(tripId, 'test')
    if (!snapshot) return 'none'
    const { stops, links } = snapshot.before
    const dates = await this.plans.datesOfTrip(tripId)
    if (!stops.every((stop) => dates.has(stop.day_id))) return 'day-missing'

    const current = await this.plans.stopsOfTrip(tripId)
    const now = new Map(current.map((stop) => [stop.id, stop]))
    const savedIds = new Set(stops.map(({ id }) => id))
    const insert = stops.filter(({ id }) => !now.has(id))
    const insertedIds = new Set(insert.map(({ id }) => id))
    await this.plans.write({
      expected: { tripId, stops: current },
      // A booking made during the test holds the time that the screen showed.
      bookings: withRealTimes({
        before: snapshot.before,
        bookings: await this.plans.bookingsOfTrip(tripId),
        links: await this.plans.linksOfTrip(tripId),
        stops: current,
        dates,
      }),
      update: stops.filter(
        (stop) => now.has(stop.id) && !isSameStop(now.get(stop.id), stop),
      ),
      insert,
      deleteIds: [...now.keys()].filter((id) => !savedIds.has(id)),
      links: links.filter(({ item_id }) => insertedIds.has(item_id)),
      movedIds: stops
        .filter((stop) => hasOtherPlace(now.get(stop.id), stop))
        .map(({ id }) => id),
      dropSnapshots: { tripId, kinds: ['test', 'undo'] },
    })
    return 'restored'
  }

  /** The undo of the test goes too, so that the real day never offers it. */
  async keepChanges(tripId: string): Promise<void> {
    await this.plans.write({
      dropSnapshots: { tripId, kinds: ['test', 'undo'] },
    })
  }
}

function hasOtherPlace(
  now: PersistedItem | undefined,
  saved: PersistedItem,
): boolean {
  return now !== undefined && !isSamePlace(now, saved)
}
