// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  makeRouteId,
  type PersistedRoute,
} from '@/domains/route/models/persisted'
import { RouteRepository } from '@/domains/route/repositories/RouteRepository'
import { sampleDevice } from '@test/helpers/backup-device'

function routeBetween(
  tripId: string,
  dayId: string,
  fromItemId: string,
  toItemId: string,
  overrides: Partial<PersistedRoute> = {},
): PersistedRoute {
  return {
    id: makeRouteId(tripId, fromItemId, toItemId),
    trip_id: tripId,
    from_item_id: fromItemId,
    to_item_id: toItemId,
    from_day_id: dayId,
    to_day_id: dayId,
    mode: 'walk',
    mode_override: false,
    distance_m: 850,
    duration_s: 600,
    geometry: null,
    source: 'haversine',
    cross_day: false,
    stale: false,
    created_at: '2026-04-01T00:00:00.000Z',
    updated_at: '2026-04-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('Issue 638: RouteRepository single-SQL upsert and batched upsertMany', () => {
  let phone: Awaited<ReturnType<typeof sampleDevice>>
  let tripId: string
  let dayId: string
  let itemIds: string[]

  let itemCoords: Map<string, { lat: number | null; lng: number | null }>

  beforeEach(async () => {
    phone = await sampleDevice()
    phone.sql.exec('DELETE FROM routes')
    const [trip] = await phone.db.execute('SELECT id FROM trips LIMIT 1')
    tripId = String(trip['id'])
    const [day] = await phone.db.execute(
      'SELECT id FROM days WHERE trip_id = ? ORDER BY day_number LIMIT 1',
      [tripId],
    )
    dayId = String(day['id'])
    const items = await phone.db.execute(
      'SELECT id, location_lat, location_lng FROM items WHERE day_id = ? ORDER BY sort_order',
      [dayId],
    )
    itemIds = items.map((row) => String(row['id']))
    itemCoords = new Map(
      items.map((row) => [
        String(row['id']),
        {
          lat: (row['location_lat'] as number | null) ?? null,
          lng: (row['location_lng'] as number | null) ?? null,
        },
      ]),
    )
  })

  const guarded = (route: PersistedRoute) => ({
    route,
    from: itemCoords.get(route.from_item_id) ?? { lat: null, lng: null },
    to: itemCoords.get(route.to_item_id) ?? { lat: null, lng: null },
  })

  it('upserts and keeps original created_at in both SQLite and returned entity', async () => {
    const repo = new RouteRepository(phone.db)
    const first = routeBetween(tripId, dayId, itemIds[0], itemIds[1], {
      created_at: '2026-04-01T00:00:00.000Z',
    })

    await repo.upsert(first)

    const returned = await repo.upsert({
      ...first,
      distance_m: 1500,
      mode: 'drive',
      created_at: '2026-09-01T00:00:00.000Z',
    })
    expect(returned.created_at).toBe('2026-04-01T00:00:00.000Z')

    const saved = await repo.findById(first.id)
    expect(saved?.distance_m).toBe(1500)
    expect(saved?.mode).toBe('drive')
    expect(saved?.created_at).toBe('2026-04-01T00:00:00.000Z')
  })

  it('saves a batch in one transaction and skips a route whose stop was deleted', async () => {
    const repo = new RouteRepository(phone.db)
    const batchSpy = vi.spyOn(phone.db, 'executeBatch')
    const valid = routeBetween(tripId, dayId, itemIds[0], itemIds[1])
    const missingStop = routeBetween(tripId, dayId, itemIds[0], 'deleted-stop')
    const secondValid = routeBetween(tripId, dayId, itemIds[1], itemIds[2])

    await repo.upsertMany([
      guarded(valid),
      guarded(missingStop),
      guarded(secondValid),
    ])

    expect(batchSpy).toHaveBeenCalledTimes(1)
    const saved = await repo.findByTripId(tripId)
    expect(saved.map((route) => route.id).sort()).toEqual(
      [valid.id, secondValid.id].sort(),
    )
  })

  it('does not overwrite a mode choice made in another window during upsertMany', async () => {
    const repo = new RouteRepository(phone.db)
    const chosen = routeBetween(tripId, dayId, itemIds[0], itemIds[1], {
      mode: 'cycle',
      mode_override: true,
      stale: false,
    })
    await repo.upsert(chosen)

    const computed = routeBetween(tripId, dayId, itemIds[0], itemIds[1], {
      mode: 'walk',
      mode_override: false,
      distance_m: 999,
      stale: false,
    })
    await repo.upsertMany([guarded(computed)])

    const saved = await repo.findById(chosen.id)
    expect(saved?.mode).toBe('cycle')
    expect(saved?.mode_override).toBe(true)
    expect(saved?.distance_m).toBe(850)
  })

  it('does not overwrite a same-mode route when another window moved a stop', async () => {
    const repo = new RouteRepository(phone.db)
    const oldCoords = itemCoords.get(itemIds[0])!
    const movedLat = (oldCoords.lat ?? 38.095) - 0.001

    // Window 1 computed A->B from oldCoords while B->C waited.
    const staleAB = routeBetween(tripId, dayId, itemIds[0], itemIds[1], {
      mode: 'walk',
      distance_m: 850,
    })
    const validBC = routeBetween(tripId, dayId, itemIds[1], itemIds[2], {
      mode: 'walk',
      distance_m: 600,
    })

    // Window 2 moves A and saves the new same-mode walk route A->B (1050 m).
    await phone.db.execute('UPDATE items SET location_lat = ? WHERE id = ?', [
      movedLat,
      itemIds[0],
    ])
    const newerAB = routeBetween(tripId, dayId, itemIds[0], itemIds[1], {
      mode: 'walk',
      distance_m: 1050,
    })
    await repo.upsert(newerAB)

    // Window 1 flushes its batch with oldCoords for A and unchanged coords for B/C.
    await repo.upsertMany([guarded(staleAB), guarded(validBC)])

    const savedAB = await repo.findById(staleAB.id)
    const savedBC = await repo.findById(validBC.id)
    expect(savedAB?.distance_m).toBe(1050)
    expect(savedBC?.distance_m).toBe(600)
  })
})
