import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { FullTrip, PersistedDay } from '@/domains/trip/models/persisted'
import {
  buildRouteCandidates,
  useRouteLayerStore,
} from '@/domains/route/stores/route-layer-store'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import type { PersistedRoute, RouteGap } from '@/domains/route/models/persisted'
import { makeRouteId } from '@/domains/route/models/persisted'

function makeFullTrip(
  items: readonly PersistedItem[],
  days?: readonly PersistedDay[],
): FullTrip {
  const tripDays = days ?? [
    {
      id: 'day-1',
      trip_id: 'japan-2026',
      format_version: '1.0',
      date: '2026-04-01',
      day_number: 1,
      body: '',
    },
  ]

  return {
    trip: {
      id: 'japan-2026',
      slug: 'japan-2026',
      format_version: '1.0',
      name: 'Japan 2026',
      start_date: '2026-04-01',
      end_date: '2026-04-03',
      home_currency: 'JPY',
      status: 'planning',
      body: '',
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    },
    destinations: [
      {
        id: 'dest-1',
        trip_id: 'japan-2026',
        name: 'Tokyo',
        lat: 35.6762,
        lng: 139.6503,
        country: 'Japan',
        sort_order: 0,
      },
    ],
    days: tripDays,
    items,
    tags: [],
  }
}

function item(
  id: string,
  sortOrder: number,
  overrides: Partial<PersistedItem> = {},
): PersistedItem {
  return {
    id,
    day_id: 'day-1',
    type: 'activity',
    name: id,
    sort_order: sortOrder,
    location: {
      name: id,
      lat: 35.65 + sortOrder * 0.01,
      lng: 139.7 + sortOrder * 0.01,
    },
    ...overrides,
  }
}

function makeRoute(
  candidate: {
    readonly trip_id: string
    readonly from_day_id: string
    readonly to_day_id: string
    readonly from_item: PersistedItem
    readonly to_item: PersistedItem
    readonly cross_day: boolean
  },
  mode: PersistedRoute['mode'] = 'drive',
): PersistedRoute {
  return {
    id: makeRouteId(
      candidate.trip_id,
      candidate.from_item.id,
      candidate.to_item.id,
    ),
    trip_id: candidate.trip_id,
    from_item_id: candidate.from_item.id,
    to_item_id: candidate.to_item.id,
    from_day_id: candidate.from_day_id,
    to_day_id: candidate.to_day_id,
    mode,
    mode_override: false,
    distance_m: 1000,
    duration_s: 600,
    geometry: null,
    source: 'haversine',
    cross_day: candidate.cross_day,
    stale: false,
    created_at: '2026-04-01T00:00:00.000Z',
    updated_at: '2026-04-01T00:00:00.000Z',
  }
}

function makeInMemoryRouteRepository(initial: readonly PersistedRoute[] = []) {
  let routes = [...initial]

  return {
    findByTripId: vi.fn((tripId: string) =>
      Promise.resolve(
        routes
          .filter((route) => route.trip_id === tripId)
          .map((route) => ({ ...route })),
      ),
    ),
    saveComputed: vi.fn((id: string, route: PersistedRoute | null) => {
      routes = routes.filter((entry) => entry.id !== id)
      if (route) routes.push(route)
      return Promise.resolve()
    }),
    upsert: vi.fn((route: PersistedRoute) => {
      const index = routes.findIndex((existing) => existing.id === route.id)
      const saved = { ...route }
      if (index === -1) {
        routes.push(saved)
      } else {
        routes[index] = saved
      }
      return Promise.resolve({ ...saved })
    }),
    markStale: vi.fn((ids: readonly string[], stale: boolean) => {
      routes = routes.map((route) =>
        ids.includes(route.id) ? { ...route, stale } : route,
      )
      return Promise.resolve()
    }),
    deleteMany: vi.fn((ids: readonly string[]) => {
      routes = routes.filter((route) => !ids.includes(route.id))
      return Promise.resolve()
    }),
    dump(): PersistedRoute[] {
      return routes.map((route) => ({ ...route }))
    },
  }
}

async function flushWatchers(): Promise<void> {
  await Promise.resolve()
  await Promise.resolve()
}

describe('buildRouteCandidates', () => {
  it('keeps a route after a rename unless the way to travel changes', () => {
    const signature = (name: string, mode: string) =>
      buildRouteCandidates({
        tripId: 'japan-2026',
        days: makeFullTrip([]).days,
        itemsByDayId: new Map([
          [
            'day-1',
            [
              item('a', 0, { name }),
              item('b', 1, { name: mode, type: 'transport' }),
              item('c', 2),
            ],
          ],
        ]),
      })[0].signature
    const original = signature('Breakfast', 'Train')
    expect(signature('Late breakfast', 'Train to town')).toBe(original)
    expect(signature('Breakfast', 'Taxi')).not.toBe(original)
  })

  it('bridges transport items and flags cross-day routes', () => {
    const days: PersistedDay[] = [
      {
        id: 'day-1',
        trip_id: 'japan-2026',
        format_version: '1.0',
        date: '2026-04-01',
        day_number: 1,
        body: '',
      },
      {
        id: 'day-2',
        trip_id: 'japan-2026',
        format_version: '1.0',
        date: '2026-04-02',
        day_number: 2,
        body: '',
      },
    ]
    const itemsByDayId = new Map<string, readonly PersistedItem[]>([
      [
        'day-1',
        [
          item('tokyo-station', 0),
          item('shinkansen', 1, {
            type: 'transport',
            name: 'Shinkansen to Kyoto',
            location: undefined,
          }),
          item('kyoto-station', 2),
        ],
      ],
      ['day-2', [item('fushimi-inari', 0, { day_id: 'day-2' })]],
    ])

    const candidates = buildRouteCandidates({
      tripId: 'japan-2026',
      days,
      itemsByDayId,
    })

    expect(candidates).toHaveLength(2)
    expect(candidates[0].from_item.id).toBe('tokyo-station')
    expect(candidates[0].to_item.id).toBe('kyoto-station')
    expect(
      candidates[0].transport_items.map((transport) => transport.id),
    ).toEqual(['shinkansen'])
    expect(candidates[0].cross_day).toBe(false)
    expect(candidates[1].from_item.id).toBe('kyoto-station')
    expect(candidates[1].to_item.id).toBe('fushimi-inari')
    expect(candidates[1].cross_day).toBe(true)
  })
})

describe('useRouteLayerStore', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    setActivePinia(createPinia())
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('publishes the new coordinates and line only after one successful save', async () => {
    const context = useTripContextStore()
    const store = useRouteLayerStore()
    const repository = makeInMemoryRouteRepository()
    const from = item('start', 0, { location: { name: 'Start' } })
    const to = item('end', 1)
    const located = item('start', 0)
    repository.saveComputed.mockRejectedValueOnce(
      new Error('Could not save the line'),
    )
    const computeRoute = vi.fn(({ candidate }) =>
      Promise.resolve({
        kind: 'route' as const,
        route: makeRoute(candidate),
        updated_items: [located],
      }),
    )
    const findTrip = vi.fn().mockResolvedValue(makeFullTrip([located, to]))
    store.start({
      db: {} as never,
      routeRepository: repository,
      computeService: { computeRoute },
      findTrip,
    })
    await context.loadTrip(
      'japan-2026',
      vi.fn().mockResolvedValue(makeFullTrip([from, to])),
    )
    await flushWatchers()
    await vi.runAllTimersAsync()
    expect(store.error).toContain('Could not save the line')
    expect(store.routes).toHaveLength(0)
    expect(findTrip).not.toHaveBeenCalled()
    await store.recomputeNow()
    expect(repository.saveComputed).toHaveBeenCalledTimes(2)
    expect(repository.upsert).not.toHaveBeenCalled()
    expect(findTrip).toHaveBeenCalledOnce()
    expect(store.routes).toHaveLength(1)
    store.stop()
  })

  it('computes and persists routes after the trip loads', async () => {
    const context = useTripContextStore()
    const store = useRouteLayerStore()
    const repository = makeInMemoryRouteRepository()
    const computeRoute = vi.fn(({ candidate }) =>
      Promise.resolve({
        kind: 'route' as const,
        route: makeRoute(candidate),
        updated_items: [],
      }),
    )

    store.start({
      db: {} as never,
      routeRepository: repository,
      computeService: { computeRoute },
      findTrip: vi.fn().mockResolvedValue(null),
      debounceMs: 2000,
    })

    await context.loadTrip(
      'japan-2026',
      vi
        .fn()
        .mockResolvedValue(
          makeFullTrip([
            item('item-1', 0),
            item('item-2', 1),
            item('item-3', 2),
          ]),
        ),
    )

    await flushWatchers()
    await vi.runAllTimersAsync()
    await flushWatchers()

    expect(store.routes).toHaveLength(2)
    expect(computeRoute).toHaveBeenCalledTimes(2)
    expect(repository.dump()).toHaveLength(2)
    expect(store.gaps).toEqual([])
  })

  it('does not save a route when its stop went away during the request', async () => {
    const context = useTripContextStore()
    const store = useRouteLayerStore()
    const repository = makeInMemoryRouteRepository()
    let answer = () => {}
    const computeRoute = vi.fn(
      ({ candidate }: { candidate: Parameters<typeof makeRoute>[0] }) =>
        new Promise<{
          kind: 'route'
          route: PersistedRoute
          updated_items: []
        }>((resolve) => {
          answer = () =>
            resolve({
              kind: 'route',
              route: makeRoute(candidate),
              updated_items: [],
            })
        }),
    )
    store.start({
      db: {} as never,
      routeRepository: repository,
      computeService: { computeRoute },
      findTrip: vi.fn().mockResolvedValue(null),
      debounceMs: 2000,
    })
    const both = [item('item-1', 0), item('item-2', 1)]
    await context.loadTrip(
      'japan-2026',
      vi.fn().mockResolvedValue(makeFullTrip(both)),
    )
    await flushWatchers()
    await vi.advanceTimersByTimeAsync(0)
    expect(computeRoute).toHaveBeenCalledTimes(1)

    await context.refresh(vi.fn().mockResolvedValue(makeFullTrip([both[0]])))
    await flushWatchers()
    answer()
    await vi.runAllTimersAsync()

    expect(repository.upsert).not.toHaveBeenCalled()
    expect(store.error).toBeNull()
  })

  it('passes through route gaps and removes the stale route for that pair', async () => {
    const context = useTripContextStore()
    const store = useRouteLayerStore()
    const repository = makeInMemoryRouteRepository([
      {
        ...makeRoute({
          trip_id: 'japan-2026',
          from_day_id: 'day-1',
          to_day_id: 'day-1',
          from_item: item('item-1', 0),
          to_item: item('item-2', 1, {
            location: undefined,
          }),
          cross_day: false,
        }),
        stale: true,
      },
    ])
    const gap: RouteGap = {
      id: makeRouteId('japan-2026', 'item-1', 'item-2'),
      trip_id: 'japan-2026',
      from_item_id: 'item-1',
      to_item_id: 'item-2',
      from_day_id: 'day-1',
      to_day_id: 'day-1',
      from_item_name: 'item-1',
      to_item_name: 'item-2',
      cross_day: false,
      reason: 'geocoding_failed',
    }

    store.start({
      db: {} as never,
      routeRepository: repository,
      computeService: {
        computeRoute: vi.fn(() =>
          Promise.resolve({
            kind: 'gap' as const,
            gap,
            updated_items: [],
          }),
        ),
      },
      findTrip: vi.fn().mockResolvedValue(null),
      debounceMs: 2000,
    })

    await context.loadTrip(
      'japan-2026',
      vi.fn().mockResolvedValue(
        makeFullTrip([
          item('item-1', 0),
          item('item-2', 1, {
            location: undefined,
          }),
        ]),
      ),
    )

    await flushWatchers()
    await vi.runAllTimersAsync()
    await flushWatchers()

    expect(store.routes).toEqual([])
    expect(store.gaps).toEqual([gap])
    expect(repository.dump()).toEqual([])
  })

  it('marks old routes stale during rapid edits and runs one debounced recompute cycle', async () => {
    const context = useTripContextStore()
    const store = useRouteLayerStore()
    const repository = makeInMemoryRouteRepository()
    const computeRoute = vi.fn(({ candidate }) =>
      Promise.resolve({
        kind: 'route' as const,
        route: makeRoute(candidate),
        updated_items: [],
      }),
    )

    store.start({
      db: {} as never,
      routeRepository: repository,
      computeService: { computeRoute },
      findTrip: vi.fn().mockResolvedValue(null),
      debounceMs: 2000,
    })

    await context.loadTrip(
      'japan-2026',
      vi
        .fn()
        .mockResolvedValue(
          makeFullTrip([
            item('item-1', 0),
            item('item-2', 1),
            item('item-3', 2),
          ]),
        ),
    )

    await flushWatchers()
    await vi.runAllTimersAsync()
    await flushWatchers()

    expect(store.routes.map((route) => route.id)).toEqual([
      makeRouteId('japan-2026', 'item-1', 'item-2'),
      makeRouteId('japan-2026', 'item-2', 'item-3'),
    ])

    computeRoute.mockClear()
    const cycleCountAfterInitialLoad = store.recomputeCount

    await context.refresh(
      vi
        .fn()
        .mockResolvedValueOnce(
          makeFullTrip([
            item('item-1', 0),
            item('item-3', 1),
            item('item-2', 2),
          ]),
        )
        .mockResolvedValueOnce(
          makeFullTrip([
            item('item-2', 0),
            item('item-1', 1),
            item('item-3', 2),
          ]),
        )
        .mockResolvedValueOnce(
          makeFullTrip([
            item('item-1', 0),
            item('item-3', 1),
            item('item-2', 2),
          ]),
        ),
    )
    await context.refresh(
      vi
        .fn()
        .mockResolvedValue(
          makeFullTrip([
            item('item-2', 0),
            item('item-1', 1),
            item('item-3', 2),
          ]),
        ),
    )
    await context.refresh(
      vi
        .fn()
        .mockResolvedValue(
          makeFullTrip([
            item('item-1', 0),
            item('item-3', 1),
            item('item-2', 2),
          ]),
        ),
    )

    await flushWatchers()

    expect(store.routes).toHaveLength(2)
    expect(store.routes.every((route) => route.stale)).toBe(true)
    expect(store.pending).toBe(true)

    await vi.advanceTimersByTimeAsync(1999)
    await flushWatchers()
    expect(computeRoute).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    await flushWatchers()

    expect(store.recomputeCount).toBe(cycleCountAfterInitialLoad + 1)
    expect(store.routes.map((route) => route.id)).toEqual([
      makeRouteId('japan-2026', 'item-1', 'item-3'),
      makeRouteId('japan-2026', 'item-3', 'item-2'),
    ])
    expect(store.routes.every((route) => !route.stale)).toBe(true)
  })

  it('persists a mode override and keeps it after recomputation', async () => {
    const context = useTripContextStore()
    const store = useRouteLayerStore()
    const repository = makeInMemoryRouteRepository()
    const computeRoute = vi.fn(({ candidate, existingRoute }) =>
      Promise.resolve({
        kind: 'route' as const,
        route: {
          ...makeRoute(
            candidate,
            existingRoute?.mode_override ? existingRoute.mode : 'drive',
          ),
          mode_override: existingRoute?.mode_override ?? false,
        },
        updated_items: [],
      }),
    )

    store.start({
      db: {} as never,
      routeRepository: repository,
      computeService: { computeRoute },
      findTrip: vi.fn().mockResolvedValue(null),
      debounceMs: 2000,
    })

    await context.loadTrip(
      'japan-2026',
      vi
        .fn()
        .mockResolvedValue(
          makeFullTrip([item('item-1', 0), item('item-2', 1)]),
        ),
    )

    await flushWatchers()
    await vi.runAllTimersAsync()
    await flushWatchers()

    const routeId = makeRouteId('japan-2026', 'item-1', 'item-2')
    const updated = await store.setModeOverride(routeId, 'cycle')

    expect(updated?.mode).toBe('cycle')
    expect(store.routes[0].mode).toBe('cycle')
    expect(store.routes[0].mode_override).toBe(true)
  })

  it('clears computing flag when syncFromContext finds nothing to recompute', async () => {
    const context = useTripContextStore()
    const store = useRouteLayerStore()
    const repository = makeInMemoryRouteRepository()
    const computeRoute = vi.fn(({ candidate }) =>
      Promise.resolve({
        kind: 'route' as const,
        route: makeRoute(candidate),
        updated_items: [],
      }),
    )

    store.start({
      db: {} as never,
      routeRepository: repository,
      computeService: { computeRoute },
      findTrip: vi.fn().mockResolvedValue(null),
      debounceMs: 2000,
    })

    await context.loadTrip(
      'japan-2026',
      vi
        .fn()
        .mockResolvedValue(
          makeFullTrip([item('item-1', 0), item('item-2', 1)]),
        ),
    )

    await flushWatchers()
    await vi.runAllTimersAsync()
    await flushWatchers()

    expect(store.computing).toBe(false)
    expect(store.routes).toHaveLength(1)

    // Trigger a context refresh with identical items — no routes need recomputing
    await context.refresh(
      vi
        .fn()
        .mockResolvedValue(
          makeFullTrip([item('item-1', 0), item('item-2', 1)]),
        ),
    )

    await flushWatchers()

    // syncFromContext should clear computing since nothing needs recompute
    expect(store.computing).toBe(false)
    expect(store.pending).toBe(false)
  })
})
