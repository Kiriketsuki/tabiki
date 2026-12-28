import { inject, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import type { Ref, ShallowRef } from 'vue'
import { storeToRefs } from 'pinia'
import { useRouter } from 'vue-router'
import type { FullTrip, PersistedTrip } from '@/domains/trip/models/persisted'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { clock, localDate, phoneTimeZone } from '@/shared/clock'
import { storageAdvice } from '@/shared/db/storage-full'
import { logger } from '@/shared/logger'
import {
  PlanChangedError,
  PlanSnapshotRepository,
} from '../repositories/PlanSnapshotRepository'
import { TestPlanService } from '../services/TestPlanService'
import { useActiveTripStore } from '../stores/active-trip-store'
import { useTestDayStore } from '../stores/test-day-store'
import { firstMorning, momentOf, nextStart } from '../test-day'
import type { TestMoment } from '../test-day'

/** A trip whose plan changed during a test that is over. */
export interface WaitingPlan {
  readonly tripId: string
  readonly name: string
}

export interface TestDayActions {
  /** The newest trip first. Missing until the read ends. */
  readonly trips: Readonly<ShallowRef<readonly PersistedTrip[] | undefined>>
  readonly waiting: Readonly<ShallowRef<WaitingPlan | undefined>>
  readonly isQuestionOpen: Ref<boolean>
  readonly busy: Readonly<Ref<boolean>>
  /** Why the last action failed. The open sheet shows it. */
  readonly error: Readonly<Ref<string | undefined>>
  readTrips(): Promise<void>
  /** Shows the first day at once. A failure opens the sheet with the reason. */
  tryTrip(tripId: string): Promise<void>
  start(tripId: string, date: string, time: string): Promise<void>
  jump(): Promise<void>
  end(): Promise<void>
  putBack(plan: WaitingPlan): Promise<void>
  keepChanges(plan: WaitingPlan): Promise<void>
}

/** The first page reads its own data first, as in `useActiveTrip`. */
const FIRST_READ_AFTER_MS = 1000

/** A reason that the person can act on. */
class TestDayProblem extends Error {}

/** Starts, moves and ends the test day. Only the frame of the app uses it. */
export function useTestDay(): TestDayActions {
  const db = inject(DB_KEY, undefined)
  const router = useRouter()
  const store = useTestDayStore()
  const activeTrip = useActiveTripStore()
  const repository = db && new TripRepository(db)
  const plans = db && new TestPlanService(new PlanSnapshotRepository(db))

  const trips = shallowRef<readonly PersistedTrip[]>()
  const waiting = shallowRef<WaitingPlan>()
  const { isQuestionOpen } = storeToRefs(store)
  const busy = ref(false)
  const error = ref<string>()

  /** One action at a time, so that no read removes a plan that a start saves. */
  let queue: Promise<unknown> = Promise.resolve()
  function inTurn(action: () => Promise<void>): Promise<void> {
    const turn = queue.then(action)
    queue = turn.catch(() => undefined)
    return turn
  }

  async function run(action: () => Promise<void>): Promise<void> {
    error.value = undefined
    busy.value = true
    try {
      await inTurn(action)
    } catch (reason) {
      logger.error('[test day] the action failed', reason)
      error.value = textOf(reason)
    } finally {
      busy.value = false
    }
  }

  async function readWaiting(): Promise<void> {
    const running = store.test?.tripId
    const found = await plans?.waiting(running)
    // The test ended or started during a slow read. Another read already waits, and
    // this old answer must not close the question.
    if (running !== store.test?.tripId) return
    waiting.value = found?.at(0)
    if (!waiting.value) isQuestionOpen.value = false
  }

  async function showMoment(
    tripId: string,
    find: (trip: FullTrip, phoneZone: string) => TestMoment | undefined,
  ): Promise<void> {
    if (!db || !repository || !plans) {
      throw new TestDayProblem('Storage is unavailable. Reload Tabiki.')
    }
    const trip = await repository.findWithEverything(tripId)
    if (!trip)
      throw new TestDayProblem('This trip is no longer on this device.')
    if (await activeTrip.findRealTrip(db)) {
      throw new TestDayProblem(
        'A real trip runs today or starts tomorrow. Test a day after that trip.',
      )
    }
    const next = find(trip, phoneTimeZone())
    if (!next) throw new TestDayProblem('This trip has no later stop.')

    const date = localDate(next.moment, next.zone)
    await plans.start(tripId, trip.trip.name, date)
    store.show(tripId, next)
    store.isSheetOpen = false
    await router.push({ name: 'today', params: { slug: tripId } })
  }

  watch(
    () => store.isSheetOpen,
    (isOpen) => {
      if (!isOpen) error.value = undefined
    },
  )

  // The test also ends by itself, in another window or for a real trip.
  watch(
    () => store.test,
    () => {
      inTurn(readWaiting).catch(logWaiting)
    },
  )
  // A page can ask for the question, and another window can own the test.
  watch(isQuestionOpen, (isOpen) => {
    if (isOpen) inTurn(readWaiting).catch(logWaiting)
  })
  let firstRead: ReturnType<typeof setTimeout> | undefined
  onMounted(() => {
    firstRead = setTimeout(() => {
      inTurn(readWaiting).catch(logWaiting)
    }, FIRST_READ_AFTER_MS)
  })
  onUnmounted(() => clearTimeout(firstRead))

  return {
    trips,
    waiting,
    isQuestionOpen,
    busy,
    error,
    async readTrips() {
      // The sheet can open with the reason of a failure, so that one stays.
      try {
        const all = (await repository?.findAll()) ?? []
        trips.value = [...all].sort((a, b) =>
          b.start_date.localeCompare(a.start_date),
        )
      } catch (reason) {
        logger.error('[test day] the trips were not read', reason)
        error.value = textOf(reason)
      }
    },
    async tryTrip(tripId) {
      await run(() => showMoment(tripId, firstMorning))
      if (error.value) store.isSheetOpen = true
    },
    start: (tripId, date, time) =>
      run(() =>
        showMoment(tripId, (trip, zone) => momentOf(trip, date, time, zone)),
      ),
    jump: () =>
      run(async () => {
        if (!store.test) return
        await showMoment(store.test.tripId, (trip, zone) =>
          nextStart(trip, clock.now(), zone),
        )
      }),
    async end() {
      // The clock is right at once. Only the question needs the database.
      store.end()
      store.isSheetOpen = false
      await run(async () => {
        await readWaiting()
        isQuestionOpen.value = waiting.value !== undefined
      })
    },
    putBack: ({ tripId }) =>
      run(async () => {
        if ((await plans?.putBack(tripId)) === 'day-missing') {
          throw new TestDayProblem(
            'A day of the old plan is gone, so Tabiki cannot put the plan back.',
          )
        }
        store.planVersion += 1
        await readWaiting()
      }),
    keepChanges: ({ tripId }) =>
      run(async () => {
        await plans?.keepChanges(tripId)
        await readWaiting()
      }),
  }
}

function logWaiting(reason: unknown): void {
  logger.error('[test day] the saved plan was not read', reason)
}

function textOf(reason: unknown): string {
  if (reason instanceof TestDayProblem) return reason.message
  if (reason instanceof PlanChangedError) {
    return 'The plan changed in another window. Try again.'
  }
  return storageAdvice(reason) ?? 'Tabiki could not do this. Try again.'
}
