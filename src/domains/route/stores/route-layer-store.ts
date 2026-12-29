import { joinsStops } from '@/domains/route/services/route-ends'
import { routeStop } from '@/domains/route/services/route-stop'
import { isFollowedTripId } from '@/domains/sharing/models/followed-trip'
import { saveError } from '@/shared/db/storage-full'
import { logger } from '@/shared/logger'
import { withoutNoPlace } from '@/shared/point'
import { computed, ref, watch } from 'vue'
import type { WatchStopHandle } from 'vue'
import { defineStore } from 'pinia'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { FullTrip, PersistedDay } from '@/domains/trip/models/persisted'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import type { PersistedRoute, RouteGap } from '@/domains/route/models/persisted'
import { makeRouteId } from '@/domains/route/models/persisted'
import {
  RouteRepository,
  type GuardedRouteUpsert,
} from '@/domains/route/repositories/RouteRepository'
import {
  RouteComputeService,
  type RouteCandidate,
} from '@/domains/route/services/RouteComputeService'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'

export interface PlannedRouteCandidate extends RouteCandidate {
  readonly id: string
  readonly order: number
  readonly signature: string
}

interface RouteRepositoryContract {
  saveComputed: RouteRepository['saveComputed']
  findByTripId(tripId: string): Promise<PersistedRoute[]>
  upsert(route: PersistedRoute): Promise<PersistedRoute>
  upsertMany?(routes: readonly GuardedRouteUpsert[]): Promise<void>
  markStale(ids: readonly string[], stale: boolean): Promise<void>
  deleteMany(ids: readonly string[]): Promise<void>
}

interface RouteComputeContract {
  computeRoute(params: {
    readonly candidate: RouteCandidate
    readonly destinations?: FullTrip['destinations']
    readonly existingRoute?: PersistedRoute | null
  }): Promise<
    | {
        readonly kind: 'route'
        readonly route: PersistedRoute
        readonly updated_items: readonly PersistedItem[]
      }
    | {
        readonly kind: 'gap'
        readonly gap: RouteGap
        readonly updated_items: readonly PersistedItem[]
      }
  >
}

export interface RouteLayerStartOptions {
  readonly db: ISqliteAdapter
  readonly debounceMs?: number
  readonly routeRepository?: RouteRepositoryContract
  readonly computeService?: RouteComputeContract
  readonly findTrip?: (slug: string) => Promise<FullTrip | null>
}

function orderedDayItems(
  days: readonly PersistedDay[],
  itemsByDayId: ReadonlyMap<string, readonly PersistedItem[]>,
): ReadonlyArray<{
  readonly day: PersistedDay
  readonly item: PersistedItem
}> {
  const ordered: Array<{
    readonly day: PersistedDay
    readonly item: PersistedItem
  }> = []

  for (const day of [...days].sort(
    (left, right) => left.day_number - right.day_number,
  )) {
    const items = [...(itemsByDayId.get(day.id) ?? [])].sort(
      (left, right) => left.sort_order - right.sort_order,
    )
    for (const item of items) {
      ordered.push({ day, item })
    }
  }

  return ordered
}

export function buildRouteCandidateSignature(
  candidate: RouteCandidate,
): string {
  return JSON.stringify([
    candidate.from_day_id,
    candidate.to_day_id,
    candidate.from_item.sort_order,
    candidate.to_item.sort_order,
    routeStop(candidate.from_item),
    routeStop(candidate.to_item),
    candidate.transport_items.map(routeStop),
  ])
}

export function buildRouteCandidates(params: {
  readonly tripId: string
  readonly days: readonly PersistedDay[]
  readonly itemsByDayId: ReadonlyMap<string, readonly PersistedItem[]>
}): PlannedRouteCandidate[] {
  const ordered = orderedDayItems(params.days, params.itemsByDayId)
  const anchors = ordered
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => entry.item.type !== 'transport')

  const candidates: PlannedRouteCandidate[] = []
  for (let index = 0; index < anchors.length - 1; index += 1) {
    const from = anchors[index]
    const to = anchors[index + 1]
    const transportItems = ordered
      .slice(from.index + 1, to.index)
      .map((entry) => entry.item)
      .filter((item) => item.type === 'transport')

    const candidate: RouteCandidate = {
      trip_id: params.tripId,
      from_day_id: from.entry.day.id,
      to_day_id: to.entry.day.id,
      from_item: from.entry.item,
      to_item: to.entry.item,
      cross_day: from.entry.day.id !== to.entry.day.id,
      transport_items: transportItems,
    }

    candidates.push({
      ...candidate,
      id: makeRouteId(params.tripId, from.entry.item.id, to.entry.item.id),
      order: index,
      signature: buildRouteCandidateSignature(candidate),
    })
  }

  return candidates
}

function applyUpdatedItems(
  candidate: PlannedRouteCandidate,
  items: readonly PersistedItem[],
): PlannedRouteCandidate {
  if (items.length === 0) {
    return candidate
  }

  const byId = new Map(items.map((item) => [item.id, item]))
  const next: RouteCandidate = {
    ...candidate,
    from_item: byId.get(candidate.from_item.id) ?? candidate.from_item,
    to_item: byId.get(candidate.to_item.id) ?? candidate.to_item,
    transport_items: candidate.transport_items.map(
      (item) => byId.get(item.id) ?? item,
    ),
  }

  return {
    ...candidate,
    ...next,
    signature: buildRouteCandidateSignature(next),
  }
}

function buildContextKey(
  context: ReturnType<typeof useTripContextStore>,
): string {
  const tripId = context.trip?.id ?? ''
  const destinations = context.destinations
    .map(
      (destination) =>
        `${destination.id}:${destination.lat}:${destination.lng}`,
    )
    .join('|')
  const days = context.days
    .map((day) => `${day.id}:${day.day_number}:${day.date}`)
    .join('|')
  const items = JSON.stringify(
    context.items.map((item) => [
      item.day_id,
      item.sort_order,
      item.name,
      routeStop(item),
    ]),
  )

  return `${tripId}::${destinations}::${days}::${items}`
}

function sortRoutes(
  routes: readonly PersistedRoute[],
  candidates: readonly PlannedRouteCandidate[],
): PersistedRoute[] {
  const order = new Map(
    candidates.map((candidate) => [candidate.id, candidate.order]),
  )
  return [...routes].sort((left, right) => {
    const leftOrder = order.get(left.id)
    const rightOrder = order.get(right.id)

    if (leftOrder != null && rightOrder != null) {
      return leftOrder - rightOrder
    }
    if (leftOrder != null) return -1
    if (rightOrder != null) return 1
    return left.updated_at.localeCompare(right.updated_at)
  })
}

function sortGaps(
  gaps: readonly RouteGap[],
  candidates: readonly PlannedRouteCandidate[],
): RouteGap[] {
  const order = new Map(
    candidates.map((candidate) => [candidate.id, candidate.order]),
  )
  return [...gaps].sort(
    (left, right) =>
      (order.get(left.id) ?? Number.MAX_SAFE_INTEGER) -
      (order.get(right.id) ?? Number.MAX_SAFE_INTEGER),
  )
}

/**
 * For a write that holds only a line of the map. The app can compute the line again,
 * so a full phone must not show a warning to a person who changed nothing.
 */
async function storeLine(write: Promise<unknown>): Promise<boolean> {
  try {
    await write
    return true
  } catch (reason) {
    logger.error('[route] Tabiki did not store a line of the map', reason)
    return false
  }
}

/**
 * Another window can store a newer line, or the way to travel that a person chose
 * there. The line in the memory of this window must not win over that.
 */
function isNewerInStore(
  stored: PersistedRoute | undefined,
  line: PersistedRoute,
): boolean {
  if (!stored) return false
  const hasOtherChoice =
    stored.mode_override && !(line.mode_override && line.mode === stored.mode)
  return hasOtherChoice || stored.updated_at > line.updated_at
}

function storedStopCoords(item: PersistedItem): {
  readonly lat: number | null
  readonly lng: number | null
} {
  const location = item.location && withoutNoPlace(item.location)
  return {
    lat: location?.lat ?? null,
    lng: location?.lng ?? null,
  }
}

export const useRouteLayerStore = defineStore('route-layer', () => {
  const context = useTripContextStore()

  const routes = ref<PersistedRoute[]>([])
  const gaps = ref<RouteGap[]>([])
  const computing = ref(false)
  const pending = ref(false)
  const started = ref(false)
  const error = ref<string | null>(null)
  const recomputeCount = ref(0)

  let stopWatcher: WatchStopHandle | null = null
  let routeRepository: RouteRepositoryContract | null = null
  let computeService: RouteComputeContract | null = null
  let findTrip: ((slug: string) => Promise<FullTrip | null>) | null = null
  let debounceMs = 2000
  let currentTripId: string | null = null
  let activeCandidates: PlannedRouteCandidate[] = []
  let knownSignatures = new Map<string, string>()
  let obsoleteRouteIds = new Set<string>()
  /** The computed lines that the database does not hold. They stay on the map. */
  let unsavedRoutes = new Map<string, PersistedRoute>()
  let flushActiveBatch: (() => Promise<void>) | null = null
  let syncVersion = 0
  let recomputeVersion = 0
  let timer: ReturnType<typeof setTimeout> | null = null

  /** Flushes buffered routes during slow network runs so completed lines survive. */
  const BATCH_FLUSH_MS = 250

  function onPageHide(): void {
    void flushActiveBatch?.()
  }

  function onVisibilityChange(): void {
    if (
      typeof document !== 'undefined' &&
      document.visibilityState === 'hidden'
    ) {
      void flushActiveBatch?.()
    }
  }

  function clearTimer(): void {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
  }

  function resetState(): void {
    routes.value = []
    gaps.value = []
    computing.value = false
    pending.value = false
    error.value = null
    activeCandidates = []
    knownSignatures = new Map()
    obsoleteRouteIds = new Set()
    unsavedRoutes = new Map()
    currentTripId = null
    clearTimer()
  }

  function defaultFindTrip(
    db: ISqliteAdapter,
  ): (slug: string) => Promise<FullTrip | null> {
    const repository = new TripRepository(db)
    return (slug) => repository.findWithEverything(slug)
  }

  async function syncFromContext(): Promise<void> {
    if (!routeRepository || !computeService || !started.value) {
      return
    }

    const trip = context.trip
    if (!trip) {
      resetState()
      return
    }

    const version = ++syncVersion
    const tripChanged = currentTripId !== trip.id
    if (tripChanged) {
      void flushActiveBatch?.()
      flushActiveBatch = null
      currentTripId = trip.id
      knownSignatures = new Map()
      obsoleteRouteIds = new Set()
      unsavedRoutes = new Map()
      gaps.value = []
    }

    const candidates = buildRouteCandidates({
      tripId: trip.id,
      days: context.days,
      itemsByDayId: context.itemsByDayId,
    })

    const stored = await routeRepository.findByTripId(trip.id)
    if (version !== syncVersion || currentTripId !== trip.id) {
      return
    }

    const persistedById = new Map(stored.map((route) => [route.id, route]))
    for (const [id, line] of unsavedRoutes) {
      if (isNewerInStore(persistedById.get(id), line)) unsavedRoutes.delete(id)
      else persistedById.set(id, line)
    }
    const persisted = [...persistedById.values()]
    const activeIds = new Set(candidates.map((candidate) => candidate.id))

    const staleIds = new Set<string>()
    const toCompute: PlannedRouteCandidate[] = []

    for (const candidate of candidates) {
      const existing = persistedById.get(candidate.id)
      const metadataChanged =
        existing != null &&
        (existing.from_day_id !== candidate.from_day_id ||
          existing.to_day_id !== candidate.to_day_id ||
          existing.cross_day !== candidate.cross_day)

      if (
        tripChanged &&
        existing &&
        !existing.stale &&
        !metadataChanged &&
        !knownSignatures.has(candidate.id) &&
        joinsStops(existing, candidate.from_item, candidate.to_item)
      ) {
        knownSignatures.set(candidate.id, candidate.signature)
      }

      const signatureChanged =
        knownSignatures.get(candidate.id) !== candidate.signature
      if (!existing || existing.stale || metadataChanged || signatureChanged) {
        toCompute.push(candidate)
        if (existing) {
          staleIds.add(existing.id)
        }
      }
    }

    for (const route of persisted) {
      if (!activeIds.has(route.id)) {
        obsoleteRouteIds.add(route.id)
        staleIds.add(route.id)
      }
    }

    if (staleIds.size > 0) {
      await storeLine(routeRepository.markStale([...staleIds], true))
    }

    const staleRoutes = persisted.map((route) =>
      staleIds.has(route.id) ? { ...route, stale: true } : route,
    )

    routes.value = sortRoutes(staleRoutes, candidates)
    gaps.value = sortGaps(
      gaps.value.filter((gap) => activeIds.has(gap.id)),
      candidates,
    )
    activeCandidates = candidates

    if (toCompute.length > 0 || obsoleteRouteIds.size > 0) {
      scheduleRecompute(tripChanged ? 0 : debounceMs)
    } else {
      clearTimer()
      pending.value = false
      computing.value = false
    }
  }

  function scheduleRecompute(delayMs: number): void {
    clearTimer()
    pending.value = true
    timer = setTimeout(() => {
      timer = null
      void recomputeNow()
    }, delayMs)
  }

  async function recomputeNow(): Promise<void> {
    if (!routeRepository || !computeService || !currentTripId) {
      return
    }

    clearTimer()
    pending.value = false
    computing.value = true
    error.value = null
    recomputeCount.value += 1

    const repository = routeRepository
    const service = computeService
    const version = ++recomputeVersion
    const tripSlug = context.trip?.slug
    const tripId = currentTripId
    const destinations = context.destinations
    const candidates = [...activeCandidates]
    const workingRoutes = new Map(
      routes.value.map((route) => [route.id, route]),
    )
    const gapMap = new Map(gaps.value.map((gap) => [gap.id, gap]))

    let refreshContext = false
    // Nobody can change a trip from a link, so its stops do not keep the places that
    // the lookup finds. Only the route stays.
    const savesPlaces = !isFollowedTripId(tripId)
    const errors: string[] = []
    const resolved = new Map<string, PersistedItem>()
    const pendingUpserts: Array<{
      readonly entry: GuardedRouteUpsert
      readonly signature: string
    }> = []
    let batchTimer: ReturnType<typeof setTimeout> | null = null
    let activeFlush = Promise.resolve()

    const clearBatchTimer = (): void => {
      if (batchTimer) {
        clearTimeout(batchTimer)
        batchTimer = null
      }
    }

    const flushPending = (): Promise<void> => {
      clearBatchTimer()
      const buffered = pendingUpserts.splice(0)
      if (buffered.length === 0) return activeFlush

      // Drop routes whose stops changed in this window so an older run never
      // overwrites a stale flag set by syncFromContext.
      const signatures =
        context.trip?.id === tripId
          ? new Map(
              buildRouteCandidates({
                tripId,
                days: context.days,
                itemsByDayId: context.itemsByDayId,
              }).map((candidate) => [candidate.id, candidate.signature]),
            )
          : null
      const ready = buffered
        .filter(
          ({ entry, signature }) =>
            !signatures || signatures.get(entry.route.id) === signature,
        )
        .map(({ entry }) => entry)
      if (ready.length === 0) return activeFlush

      activeFlush = activeFlush.then(async () => {
        if (repository.upsertMany) {
          const isStored = await storeLine(repository.upsertMany(ready))
          if (currentTripId === tripId) {
            for (const { route: savedRoute } of ready) {
              if (isStored) unsavedRoutes.delete(savedRoute.id)
              // The person can open another trip while the phone still tries to write.
              else unsavedRoutes.set(savedRoute.id, savedRoute)
            }
          }
        } else {
          for (const { route: savedRoute } of ready) {
            const isStored = await storeLine(repository.upsert(savedRoute))
            if (currentTripId === tripId) {
              if (isStored) unsavedRoutes.delete(savedRoute.id)
              else unsavedRoutes.set(savedRoute.id, savedRoute)
            }
          }
        }
      })
      return activeFlush
    }

    const scheduleBatchFlush = (): void => {
      if (batchTimer) return
      batchTimer = setTimeout(() => {
        batchTimer = null
        void flushPending()
      }, BATCH_FLUSH_MS)
    }

    flushActiveBatch = flushPending
    try {
      for (const original of candidates) {
        const candidate = applyUpdatedItems(
          original,
          [original.from_item, original.to_item].flatMap(
            (item) => resolved.get(item.id) ?? [],
          ),
        )
        const signed = savesPlaces ? candidate : original
        const route = workingRoutes.get(candidate.id) ?? null
        if (
          knownSignatures.get(candidate.id) === signed.signature &&
          route &&
          !route.stale
        ) {
          continue
        }

        try {
          const result = await service.computeRoute({
            candidate,
            destinations,
            existingRoute: route,
          })

          if (version !== recomputeVersion || currentTripId !== tripId) {
            await flushPending()
            return
          }

          // The user can delete a stop while the route server answers. The
          // database then refuses the route, because its stop is gone.
          const currentCandidate = activeCandidates.find(
            (active) => active.id === candidate.id,
          )
          if (!currentCandidate) {
            continue
          }

          const hasLocations = savesPlaces && result.updated_items.length > 0
          if (hasLocations) {
            await flushPending()
            await repository.saveComputed(
              candidate.id,
              result.kind === 'route' ? result.route : null,
              [candidate.from_item, candidate.to_item],
              result.updated_items,
            )
            refreshContext = true
          }
          // The next route of this run uses the same places.
          for (const item of result.updated_items) resolved.set(item.id, item)
          if (result.kind === 'route') {
            if (hasLocations) {
              unsavedRoutes.delete(result.route.id)
            } else {
              pendingUpserts.push({
                entry: {
                  route: result.route,
                  from: storedStopCoords(signed.from_item),
                  to: storedStopCoords(signed.to_item),
                },
                signature: original.signature,
              })
              scheduleBatchFlush()
            }
            workingRoutes.set(result.route.id, result.route)
            gapMap.delete(result.route.id)
          } else {
            if (!hasLocations)
              await storeLine(repository.deleteMany([result.gap.id]))
            unsavedRoutes.delete(result.gap.id)
            workingRoutes.delete(result.gap.id)
            gapMap.set(result.gap.id, result.gap)
          }
          knownSignatures.set(
            candidate.id,
            savesPlaces
              ? applyUpdatedItems(candidate, result.updated_items).signature
              : original.signature,
          )
        } catch (reason) {
          if (version !== recomputeVersion || currentTripId !== tripId) {
            await flushPending()
            return
          }
          errors.push(saveError(reason, 'Failed to recompute routes'))
        }
      }

      await flushPending()

      if (version !== recomputeVersion || currentTripId !== tripId) {
        return
      }

      const obsoleteIds = [...obsoleteRouteIds]
      if (obsoleteIds.length > 0) {
        const isStored = await storeLine(repository.deleteMany(obsoleteIds))
        if (currentTripId === tripId) {
          for (const id of obsoleteIds) {
            workingRoutes.delete(id)
            knownSignatures.delete(id)
            unsavedRoutes.delete(id)
            if (isStored) obsoleteRouteIds.delete(id)
          }
        }
      }

      error.value = errors.length > 0 ? [...new Set(errors)].join('; ') : null

      if (version !== recomputeVersion || currentTripId !== tripId) {
        computing.value = false
        return
      }

      routes.value = sortRoutes([...workingRoutes.values()], candidates)
      gaps.value = sortGaps([...gapMap.values()], candidates)
      computing.value = false

      if (refreshContext && findTrip && tripSlug) {
        await context.refresh(findTrip)
      }
    } finally {
      clearBatchTimer()
      if (flushActiveBatch === flushPending) flushActiveBatch = null
    }
  }

  function start(options: RouteLayerStartOptions): void {
    stop()

    debounceMs = options.debounceMs ?? 2000
    routeRepository = options.routeRepository ?? new RouteRepository(options.db)
    computeService = options.computeService ?? new RouteComputeService()
    findTrip = options.findTrip ?? defaultFindTrip(options.db)
    started.value = true
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', onPageHide)
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange)
    }
    stopWatcher = watch(
      () => buildContextKey(context),
      () => {
        void syncFromContext()
      },
      { immediate: true },
    )
  }

  function stop(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('pagehide', onPageHide)
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
    void flushActiveBatch?.()
    flushActiveBatch = null
    clearTimer()
    if (stopWatcher) {
      stopWatcher()
      stopWatcher = null
    }

    syncVersion++
    recomputeVersion++
    routeRepository = null
    computeService = null
    findTrip = null
    started.value = false
    resetState()
  }

  async function setModeOverride(
    routeId: string,
    mode: PersistedRoute['mode'],
  ): Promise<PersistedRoute | null> {
    if (!routeRepository) {
      return null
    }

    const existing = routes.value.find((route) => route.id === routeId)
    if (!existing) {
      return null
    }

    let saved: PersistedRoute
    try {
      saved = await routeRepository.upsert({
        ...existing,
        mode,
        mode_override: true,
        stale: true,
      })
    } catch (reason) {
      error.value = saveError(reason, 'Failed to save route')
      throw reason
    }

    if (!started.value) {
      return null
    }

    unsavedRoutes.delete(routeId)
    routes.value = sortRoutes(
      routes.value.map((route) => (route.id === routeId ? saved : route)),
      activeCandidates,
    )
    knownSignatures.delete(routeId)

    await recomputeNow()
    return routes.value.find((route) => route.id === routeId) ?? saved
  }

  return {
    routes: computed(() => routes.value),
    gaps: computed(() => gaps.value),
    computing: computed(() => computing.value),
    pending: computed(() => pending.value),
    started: computed(() => started.value),
    error: computed(() => error.value),
    recomputeCount: computed(() => recomputeCount.value),
    start,
    stop,
    recomputeNow,
    setModeOverride,
  }
})
