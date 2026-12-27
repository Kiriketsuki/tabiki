// @vitest-environment node
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import { makeRouteId } from '@/domains/route/models/persisted'
import { RouteRepository } from '@/domains/route/repositories/RouteRepository'
import type { RouteCandidate } from '@/domains/route/services/RouteComputeService'
import { useRouteLayerStore } from '@/domains/route/stores/route-layer-store'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import { sampleDevice } from '@test/helpers/backup-device'

// Migration 10 refuses each change of a trip from a link. The lookup of a route can
// find the place of a stop, and it must keep the route without that place.

const TRIP = `shared-${'a'.repeat(32)}`
const DAY = 'followed-day'
const STOPS = ['one', 'two', 'three']

let phone: Awaited<ReturnType<typeof sampleDevice>>
beforeEach(async () => {
  vi.useFakeTimers()
  setActivePinia(createPinia())
  phone = await sampleDevice()
  phone.sql.exec(`
    INSERT INTO trips SELECT '${TRIP}', format_version, name, start_date, end_date, home_currency, status, body, NULL, '', '' FROM trips LIMIT 1;
    INSERT INTO days (id, trip_id, format_version, date, day_number) VALUES ('${DAY}', '${TRIP}', '1.0', '2027-05-10', 1);
  `)
  STOPS.forEach((id, order) =>
    phone.sql.exec(
      `INSERT INTO items (id, day_id, type, name, sort_order, location_name) VALUES ('${id}', '${DAY}', 'activity', '${id}', ${order}, 'Place ${id}')`,
    ),
  )
  phone.sql.exec(
    `INSERT INTO followed_trips (id, link_secret, version, checked_at) VALUES ('${TRIP}', 's', 1, '')`,
  )
})
afterEach(() => vi.useRealTimers())

const place = (item: PersistedItem): PersistedItem => ({
  ...item,
  location: { name: item.name, lat: 38.7, lng: -9.1 },
})

/** Finds a place for each stop that has none, as the real service does. */
const computeRoute = vi.fn(({ candidate }: { candidate: RouteCandidate }) => {
  const { from_item, to_item, trip_id } = candidate
  return Promise.resolve({
    kind: 'route' as const,
    route: {
      id: makeRouteId(trip_id, from_item.id, to_item.id),
      trip_id,
      from_item_id: from_item.id,
      to_item_id: to_item.id,
      from_day_id: candidate.from_day_id,
      to_day_id: candidate.to_day_id,
      mode: 'walk' as const,
      mode_override: false,
      distance_m: 900,
      duration_s: 600,
      geometry: null,
      source: 'haversine' as const,
      cross_day: false,
      stale: false,
      created_at: '',
      updated_at: '',
    },
    updated_items: [from_item, to_item]
      .filter(({ location }) => location?.lat === undefined)
      .map(place),
  })
})

it('keeps the routes of a followed trip, and looks each one up only once', async () => {
  const trips = new TripRepository(phone.db)
  const findTrip = (slug: string) => trips.findWithEverything(slug)
  const before = await findTrip(TRIP)
  const context = useTripContextStore()
  const layer = useRouteLayerStore()
  layer.start({ db: phone.db, computeService: { computeRoute }, findTrip })
  await context.loadTrip(TRIP, findTrip)
  await vi.advanceTimersByTimeAsync(10_000)
  await layer.recomputeNow()
  await context.refresh(findTrip)
  await vi.advanceTimersByTimeAsync(10_000)
  layer.stop()

  expect(layer.error ?? '').toBe('')
  expect(await new RouteRepository(phone.db).findByTripId(TRIP)).toHaveLength(2)
  expect(await findTrip(TRIP)).toEqual(before)
  expect(computeRoute).toHaveBeenCalledTimes(2)
  // The second route gets the place of the middle stop from the first one.
  const [, second] = computeRoute.mock.calls
  expect(second[0].candidate.from_item.location?.lat).toBe(38.7)
})
