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
import { HaversineService } from '@/domains/route/services/HaversineService'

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
    upsertMany: vi.fn(
      (batch: readonly { readonly route: PersistedRoute }[]) => {
        for (const { route } of batch) {
          const index = routes.findIndex((existing) => existing.id === route.id)
          const saved = { ...route }
          if (index === -1) {
            routes.push(saved)
          } else {
            routes[index] = saved
          }
        }
        return Promise.resolve()
      },
    ),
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

  describe('on a full phone', () => {
    const full = new Error('database or disk is full')
    const STOPS = [item('item-1', 0), item('item-2', 1), item('item-3', 2)]
    const warning = vi.fn()

    beforeEach(() => {
      warning.mockReset()
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
      window.addEventListener('tabiki:storage-full', warning)
    })
    afterEach(() => {
      window.removeEventListener('tabiki:storage-full', warning)
      vi.restoreAllMocks()
    })

    /** Opens the trip and waits until the store computed each line. */
    async function openTrip(
      repository: ReturnType<typeof makeInMemoryRouteRepository>,
      { stops = STOPS, found = [] as readonly PersistedItem[] } = {},
    ) {
      const context = useTripContextStore()
      const store = useRouteLayerStore()
      const computeRoute = vi.fn(({ candidate }) =>
        Promise.resolve({
          kind: 'route' as const,
          route: makeRoute(candidate),
          updated_items: found,
        }),
      )
      const settle = async () => {
        await flushWatchers()
        await vi.runAllTimersAsync()
      }
      store.start({
        db: {} as never,
        routeRepository: repository,
        computeService: { computeRoute },
        findTrip: vi.fn().mockResolvedValue(null),
      })
      const load = vi.fn().mockResolvedValue(makeFullTrip(stops))
      await context.loadTrip('japan-2026', load)
      await settle()
      const change = async (next: readonly PersistedItem[]) => {
        await context.refresh(vi.fn().mockResolvedValue(makeFullTrip(next)))
        await settle()
      }
      return { store, computeRoute, change }
    }

    it('shows each line without a warning when nobody changed the trip', async () => {
      const repository = makeInMemoryRouteRepository()
      repository.upsertMany.mockRejectedValue(full)
      const { store } = await openTrip(repository)

      expect(repository.dump()).toEqual([])
      expect(store.routes).toHaveLength(2)
      expect(store.error).toBeNull()
      expect(warning).not.toHaveBeenCalled()
      expect(console.error).toHaveBeenCalledTimes(1)
    })

    it('keeps the lines on the map after a small change of the trip', async () => {
      const repository = makeInMemoryRouteRepository()
      repository.upsertMany.mockRejectedValue(full)
      const { store, computeRoute, change } = await openTrip(repository)
      computeRoute.mockClear()
      await change([
        item('item-1', 0, { name: 'Breakfast' }),
        ...STOPS.slice(1),
      ])

      expect(store.routes).toHaveLength(2)
      expect(store.routes.every((route) => !route.stale)).toBe(true)
      expect(computeRoute).not.toHaveBeenCalled()
    })

    it('computes a line again that it did not store when its stop moves', async () => {
      const repository = makeInMemoryRouteRepository()
      repository.upsertMany.mockRejectedValue(full)
      const { store, computeRoute, change } = await openTrip(repository)
      computeRoute.mockClear()
      const moved = item('item-3', 2, {
        location: { name: 'item-3', lat: 36, lng: 140 },
      })
      await change([...STOPS.slice(0, 2), moved])

      expect(computeRoute).toHaveBeenCalledOnce()
      expect(store.routes).toHaveLength(2)
      await change(STOPS.slice(0, 2))
      expect(store.routes.map((route) => route.to_item_id)).toEqual(['item-2'])
    })

    it.each([
      ['before', '2020-01-01'],
      ['after', '2099-01-01'],
    ])(
      'keeps the choice of a person in another window, %s this line',
      async (_, updated_at) => {
        const repository = makeInMemoryRouteRepository()
        repository.upsertMany.mockRejectedValue(full)
        const { store, computeRoute, change } = await openTrip(repository)
        const chosen = {
          ...store.routes[0],
          mode: 'cycle' as const,
          mode_override: true,
          updated_at,
        }
        repository.findByTripId.mockResolvedValue([chosen])
        computeRoute.mockClear()
        const place = { name: 'item-1', lat: 35, lng: 139 }
        await change([
          item('item-1', 0, { location: place }),
          ...STOPS.slice(1),
        ])

        expect(computeRoute).toHaveBeenCalledOnce()
        expect(computeRoute.mock.calls[0][0].existingRoute).toMatchObject({
          mode: 'cycle',
          mode_override: true,
        })
      },
    )

    it('uses a newer line that another window stored', async () => {
      const repository = makeInMemoryRouteRepository()
      repository.upsertMany.mockRejectedValue(full)
      const { store, change } = await openTrip(repository)
      const newer = {
        ...store.routes[0],
        distance_m: 1234,
        updated_at: '2099-01-01',
      }
      repository.findByTripId.mockResolvedValue([newer])
      await change([
        item('item-1', 0, { name: 'Breakfast' }),
        ...STOPS.slice(1),
      ])

      expect(store.routes.map((route) => route.distance_m)).toEqual([
        1234, 1000,
      ])
    })

    it('replaces an old line when the phone refuses each write', async () => {
      const old = {
        trip_id: 'japan-2026',
        from_day_id: 'day-0',
        to_day_id: 'day-1',
        cross_day: true,
      }
      const repository = makeInMemoryRouteRepository([
        makeRoute({ ...old, from_item: STOPS[0], to_item: STOPS[1] }),
        makeRoute({ ...old, from_item: STOPS[0], to_item: STOPS[2] }),
      ])
      repository.markStale.mockRejectedValue(full)
      repository.upsertMany.mockRejectedValue(full)
      repository.deleteMany.mockRejectedValue(full)
      const { store } = await openTrip(repository)

      expect(
        store.routes.map(({ from_item_id, to_item_id, cross_day }) => [
          from_item_id,
          to_item_id,
          cross_day,
        ]),
      ).toEqual([
        ['item-1', 'item-2', false],
        ['item-2', 'item-3', false],
      ])
      expect(warning).not.toHaveBeenCalled()
    })

    it('keeps a line out of the trip that the person opened meanwhile', async () => {
      const repository = makeInMemoryRouteRepository()
      let refuse = () => {}
      repository.upsertMany.mockImplementationOnce(
        () => new Promise((_, reject) => (refuse = () => reject(full))),
      )
      const { store } = await openTrip(repository, {
        stops: STOPS.slice(0, 2),
      })
      const other = makeFullTrip([item('item-8', 0), item('item-9', 1)])
      await useTripContextStore().loadTrip(
        'rome-2026',
        vi.fn().mockResolvedValue({
          ...other,
          trip: { ...other.trip, id: 'rome-2026', slug: 'rome-2026' },
        }),
      )
      await flushWatchers()
      refuse()
      await vi.runAllTimersAsync()
      await useTripContextStore().refresh(
        vi.fn().mockResolvedValue({
          ...other,
          trip: { ...other.trip, id: 'rome-2026', slug: 'rome-2026' },
          items: [item('item-8', 0, { name: 'Lunch' }), item('item-9', 1)],
        }),
      )
      await flushWatchers()

      expect(store.routes.map((route) => route.trip_id)).toEqual(['rome-2026'])
    })

    it('warns when the lookup cannot write a new place into a stop', async () => {
      const repository = makeInMemoryRouteRepository()
      repository.saveComputed.mockRejectedValue(full)
      const { store } = await openTrip(repository, {
        stops: [item('item-1', 0, { location: { name: 'Start' } }), STOPS[1]],
        found: [STOPS[0]],
      })

      expect(warning).toHaveBeenCalledOnce()
      expect(store.error).toContain('This phone is full')
    })

    it('warns when the way to travel that a person chose is lost', async () => {
      const repository = makeInMemoryRouteRepository()
      const { store } = await openTrip(repository)
      repository.upsert.mockRejectedValue(full)

      await expect(
        store.setModeOverride(store.routes[0].id, 'cycle'),
      ).rejects.toThrow()
      expect(warning).toHaveBeenCalledOnce()
    })
  })

  it.each([
    ['a straight line', 'haversine' as const],
    ['a line along the roads', 'ors' as const],
  ])(
    'computes %s again after a restart when its stop is at another place',
    async (_, source) => {
      const context = useTripContextStore()
      const store = useRouteLayerStore()
      const [from, to] = [item('item-1', 0), item('item-2', 1)]
      const far = item('item-2', 1, {
        location: { name: 'item-2', lat: 35.8, lng: 139.9 },
      })
      const lineBetween = (first: PersistedItem, last: PersistedItem) => {
        const ends = [first, last].map(({ location }) => [
          Number(location?.lng),
          Number(location?.lat),
        ]) as [[number, number], [number, number]]
        return {
          ...makeRoute({
            trip_id: 'japan-2026',
            from_day_id: 'day-1',
            to_day_id: 'day-1',
            from_item: first,
            to_item: last,
            cross_day: false,
          }),
          source,
          distance_m: new HaversineService().distanceMeters(
            { lat: ends[0][1], lng: ends[0][0] },
            { lat: ends[1][1], lng: ends[1][0] },
          ),
          geometry:
            source === 'ors'
              ? { type: 'LineString' as const, coordinates: ends, ends }
              : null,
        }
      }
      // The phone was full, so the old line does not say that it is stale.
      const repository = makeInMemoryRouteRepository([lineBetween(from, to)])
      const computeRoute = vi.fn(() =>
        Promise.resolve({
          kind: 'route' as const,
          route: lineBetween(from, far),
          updated_items: [],
        }),
      )
      const start = async () => {
        store.start({
          db: {} as never,
          routeRepository: repository,
          computeService: { computeRoute },
          findTrip: vi.fn().mockResolvedValue(null),
        })
        await context.loadTrip(
          'japan-2026',
          vi.fn().mockResolvedValue(makeFullTrip([from, far])),
        )
        await flushWatchers()
        await vi.runAllTimersAsync()
        store.stop()
      }
      await start()
      expect(computeRoute).toHaveBeenCalledOnce()
      expect(repository.dump()).toEqual([lineBetween(from, far)])

      await start()
      expect(computeRoute).toHaveBeenCalledOnce()
    },
  )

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
    expect(repository.upsertMany).toHaveBeenCalledTimes(1)
    expect(repository.upsert).not.toHaveBeenCalled()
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
    expect(repository.upsertMany).not.toHaveBeenCalled()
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

  it('keeps a route saved in another window after an earlier gap while a later route is still computing', async () => {
    const context = useTripContextStore()
    const store = useRouteLayerStore()
    const a = item('item-a', 0, { location: undefined })
    const b = item('item-b', 1)
    const c = item('item-c', 2)
    const repository = makeInMemoryRouteRepository()
    let releaseSecond!: () => void
    const computeRoute = vi.fn(({ candidate }) => {
      if (candidate.from_item.id === 'item-a') {
        return Promise.resolve({
          kind: 'gap' as const,
          gap: {
            id: candidate.id,
            trip_id: candidate.trip_id,
            from_item_id: a.id,
            to_item_id: b.id,
            from_day_id: 'day-1',
            to_day_id: 'day-1',
            from_item_name: a.name,
            to_item_name: b.name,
            cross_day: false,
            reason: 'missing_from_coordinates' as const,
          },
          updated_items: [],
        })
      }
      return new Promise<{
        kind: 'route'
        route: PersistedRoute
        updated_items: []
      }>((resolve) => {
        releaseSecond = () =>
          resolve({
            kind: 'route',
            route: makeRoute(candidate),
            updated_items: [],
          })
      })
    })

    store.start({
      db: {} as never,
      routeRepository: repository,
      computeService: { computeRoute },
      findTrip: vi.fn().mockResolvedValue(null),
    })
    await context.loadTrip(
      'japan-2026',
      vi.fn().mockResolvedValue(makeFullTrip([a, b, c])),
    )
    await flushWatchers()
    await vi.advanceTimersByTimeAsync(0)

    // Second window adds coordinates for A and saves A->B as cycle while B->C waits.
    const chosenAB = {
      ...makeRoute(
        {
          trip_id: 'japan-2026',
          from_day_id: 'day-1',
          to_day_id: 'day-1',
          from_item: item('item-a', 0),
          to_item: b,
          cross_day: false,
        },
        'cycle',
      ),
      mode_override: true,
    }
    await repository.upsert(chosenAB)

    releaseSecond()
    await vi.runAllTimersAsync()
    await flushWatchers()

    const saved = repository.dump()
    expect(saved.find((route) => route.id === chosenAB.id)?.mode).toBe('cycle')
    expect(saved).toHaveLength(2)
  })

  it('saves already computed routes and does not throw when stopped while a later route rejects', async () => {
    const context = useTripContextStore()
    const store = useRouteLayerStore()
    const stops = [item('item-1', 0), item('item-2', 1), item('item-3', 2)]
    const repository = makeInMemoryRouteRepository()
    let failSecond!: (reason: Error) => void
    const computeRoute = vi.fn(({ candidate }) => {
      if (candidate.from_item.id === 'item-1') {
        return Promise.resolve({
          kind: 'route' as const,
          route: makeRoute(candidate),
          updated_items: [],
        })
      }
      return new Promise<never>((_resolve, reject) => {
        failSecond = reject
      })
    })

    store.start({
      db: {} as never,
      routeRepository: repository,
      computeService: { computeRoute },
      findTrip: vi.fn().mockResolvedValue(null),
    })
    await context.loadTrip(
      'japan-2026',
      vi.fn().mockResolvedValue(makeFullTrip(stops)),
    )
    await flushWatchers()
    await vi.advanceTimersByTimeAsync(0)

    store.stop()
    failSecond(new Error('network lost'))
    await flushWatchers()
    await vi.runAllTimersAsync()

    expect(repository.dump().map((route) => route.id)).toEqual([
      makeRouteId('japan-2026', 'item-1', 'item-2'),
    ])
  })

  it('does not flush a buffered route whose stop moved and became stale during the run', async () => {
    const context = useTripContextStore()
    const store = useRouteLayerStore()
    const stops = [item('item-1', 0), item('item-2', 1), item('item-3', 2)]
    const repository = makeInMemoryRouteRepository()
    let releaseSecond!: () => void
    let call = 0
    const computeRoute = vi.fn(({ candidate }) => {
      call += 1
      if (call === 1) {
        return Promise.resolve({
          kind: 'route' as const,
          route: makeRoute(candidate),
          updated_items: [],
        })
      }
      if (call === 2) {
        return new Promise<{
          kind: 'route'
          route: PersistedRoute
          updated_items: []
        }>((resolve) => {
          releaseSecond = () =>
            resolve({
              kind: 'route',
              route: makeRoute(candidate),
              updated_items: [],
            })
        })
      }
      return Promise.resolve({
        kind: 'route' as const,
        route: { ...makeRoute(candidate), distance_m: 2222 },
        updated_items: [],
      })
    })

    store.start({
      db: {} as never,
      routeRepository: repository,
      computeService: { computeRoute },
      findTrip: vi.fn().mockResolvedValue(null),
      debounceMs: 2000,
    })
    await context.loadTrip(
      'japan-2026',
      vi.fn().mockResolvedValue(makeFullTrip(stops)),
    )
    await flushWatchers()
    await vi.advanceTimersByTimeAsync(0)

    // Move item-1 while route 2->3 is waiting. Route 1->2 is now stale.
    const moved = item('item-1', 0, {
      location: { name: 'item-1', lat: 36, lng: 140 },
    })
    await context.refresh(
      vi.fn().mockResolvedValue(makeFullTrip([moved, stops[1], stops[2]])),
    )
    await flushWatchers()

    // Release old route 2->3 before the debounce timer starts the next run.
    releaseSecond()
    await flushWatchers()

    // Route 1->2 from the old run must not be flushed with stale=false.
    const savedBeforeNewRun = repository
      .dump()
      .find(
        (route) => route.id === makeRouteId('japan-2026', 'item-1', 'item-2'),
      )
    expect(savedBeforeNewRun).toBeUndefined()
  })

  it('flushes a finished route on a timer while a later route still waits', async () => {
    const context = useTripContextStore()
    const store = useRouteLayerStore()
    const stops = [item('item-1', 0), item('item-2', 1), item('item-3', 2)]
    const repository = makeInMemoryRouteRepository()
    const computeRoute = vi.fn(({ candidate }) => {
      if (candidate.from_item.id === 'item-1') {
        return Promise.resolve({
          kind: 'route' as const,
          route: makeRoute(candidate),
          updated_items: [],
        })
      }
      return new Promise<never>(() => {})
    })

    store.start({
      db: {} as never,
      routeRepository: repository,
      computeService: { computeRoute },
      findTrip: vi.fn().mockResolvedValue(null),
    })
    await context.loadTrip(
      'japan-2026',
      vi.fn().mockResolvedValue(makeFullTrip(stops)),
    )
    await flushWatchers()
    await vi.advanceTimersByTimeAsync(0)
    expect(repository.dump()).toHaveLength(0)

    await vi.advanceTimersByTimeAsync(300)
    await flushWatchers()

    expect(repository.dump().map((route) => route.id)).toEqual([
      makeRouteId('japan-2026', 'item-1', 'item-2'),
    ])
  })

  it('flushes a finished route immediately on pagehide while a later route still waits', async () => {
    const context = useTripContextStore()
    const store = useRouteLayerStore()
    const stops = [item('item-1', 0), item('item-2', 1), item('item-3', 2)]
    const repository = makeInMemoryRouteRepository()
    const computeRoute = vi.fn(({ candidate }) => {
      if (candidate.from_item.id === 'item-1') {
        return Promise.resolve({
          kind: 'route' as const,
          route: makeRoute(candidate),
          updated_items: [],
        })
      }
      return new Promise<never>(() => {})
    })

    store.start({
      db: {} as never,
      routeRepository: repository,
      computeService: { computeRoute },
      findTrip: vi.fn().mockResolvedValue(null),
    })
    await context.loadTrip(
      'japan-2026',
      vi.fn().mockResolvedValue(makeFullTrip(stops)),
    )
    await flushWatchers()
    await vi.advanceTimersByTimeAsync(0)
    expect(repository.dump()).toHaveLength(0)

    window.dispatchEvent(new Event('pagehide'))
    await flushWatchers()

    expect(repository.dump().map((route) => route.id)).toEqual([
      makeRouteId('japan-2026', 'item-1', 'item-2'),
    ])
  })

  it('flushes a finished route when the page hides while a later route still waits', async () => {
    const context = useTripContextStore()
    const store = useRouteLayerStore()
    const stops = [item('item-1', 0), item('item-2', 1), item('item-3', 2)]
    const repository = makeInMemoryRouteRepository()
    const computeRoute = vi.fn(({ candidate }) => {
      if (candidate.from_item.id === 'item-1') {
        return Promise.resolve({
          kind: 'route' as const,
          route: makeRoute(candidate),
          updated_items: [],
        })
      }
      return new Promise<never>(() => {})
    })

    store.start({
      db: {} as never,
      routeRepository: repository,
      computeService: { computeRoute },
      findTrip: vi.fn().mockResolvedValue(null),
    })
    await context.loadTrip(
      'japan-2026',
      vi.fn().mockResolvedValue(makeFullTrip(stops)),
    )
    await flushWatchers()
    await vi.advanceTimersByTimeAsync(0)
    expect(repository.dump()).toHaveLength(0)

    const visibility = vi
      .spyOn(document, 'visibilityState', 'get')
      .mockReturnValue('hidden')
    try {
      document.dispatchEvent(new Event('visibilitychange'))
      await flushWatchers()
    } finally {
      visibility.mockRestore()
    }

    expect(repository.dump().map((route) => route.id)).toEqual([
      makeRouteId('japan-2026', 'item-1', 'item-2'),
    ])
  })
})
