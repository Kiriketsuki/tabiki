import { computed, onUnmounted, ref, shallowRef, watch } from 'vue'
import type { FullTrip } from '@/domains/trip/models/persisted'
import {
  isWaiting,
  type PlannedShare,
} from '@/domains/sharing/models/planned-share'
import {
  findCodesToCheck,
  type CodeLine,
} from '@/domains/sharing/services/code-check'
import {
  NOTHING_EXTRA,
  type PublishResult,
} from '@/domains/sharing/services/publish-service'
import { ShareStoreError } from '@/domains/sharing/services/share-store'
import {
  buildSharedCopy,
  type ShareSwitches,
} from '@/domains/sharing/services/shared-copy'
import type { Sharing } from '@/domains/sharing/sharing'

export type ShareStatus =
  | 'not-shared'
  | 'published'
  | 'changed'
  | 'from-other'
  | 'unsure'
  | 'waiting'
  | 'stopping'
  | 'stopped'

const WAITING =
  'Tabiki keeps this publish on the phone and tries again by itself.'
const NEW_LINES =
  'Tabiki sent nothing, because the trip has new lines to check. Look at them and publish again.'
const UNEXPECTED = 'Tabiki could not do this. Try again.'

const messageOf = (error: unknown): string =>
  error instanceof ShareStoreError ? error.message : UNEXPECTED

function problemOf(result: PublishResult, isStop: boolean): string {
  switch (result.kind) {
    case 'waiting':
      // The status already says in plain words that the stop waits.
      return isStop ? '' : WAITING
    case 'check-lines':
      return NEW_LINES
    case 'too-large':
    case 'sign-in-needed':
      return new ShareStoreError(result.kind).message
    default:
      return ''
  }
}

function statusOf(
  share: PlannedShare | null,
  hasChanges: boolean,
): ShareStatus {
  if (!share) return 'not-shared'
  if (share.stop === 'done') return 'stopped'
  if (share.stop === 'waiting') return 'stopping'
  if (isWaiting(share)) return 'waiting'
  if (share.pending) return 'unsure'
  if (share.version === 0) return 'not-shared'
  if (share.lastFromOther) return 'from-other'
  return hasChanges ? 'changed' : 'published'
}

/** The state and the actions of the share screen for one trip. */
export function useShareScreen(
  tripId: string,
  { publisher, store, sessions }: Sharing,
  findTrip: (tripId: string) => Promise<FullTrip | null>,
) {
  const trip = shallowRef<FullTrip | null>(null)
  const share = shallowRef<PlannedShare | null>(null)
  const session = shallowRef(sessions.load())
  const loaded = ref(false)
  const busy = ref(false)
  const problem = ref('')
  const hasChanges = ref(false)
  const askToReplace = ref(false)
  /** The planner looked at the lines that look like a code. */
  const accepted = ref(false)

  const switches = computed(() => share.value?.switches ?? NOTHING_EXTRA)
  const status = computed(() => statusOf(share.value, hasChanges.value))
  const signedIn = computed(() => session.value !== null)
  /** The address of the planner who must sign in for this link. */
  const otherPlanner = computed<string | null>(() => {
    const planner = share.value?.planner
    const isUsed = status.value !== 'not-shared' && status.value !== 'stopped'
    return session.value && planner && isUsed
      ? planner.id === session.value.plannerId
        ? null
        : planner.email
      : null
  })
  const codeLines = computed<readonly CodeLine[]>(() => {
    if (!trip.value) return []
    const checked = new Set(share.value?.checkedLines)
    return findCodesToCheck(buildSharedCopy(trip.value, switches.value)).filter(
      ({ text }) => !checked.has(text),
    )
  })
  const link = computed(() =>
    share.value && share.value.version > 0 && !share.value.stop
      ? `${window.location.origin}/s#${share.value.linkSecret}`
      : null,
  )
  // A new line needs a new look.
  watch(
    () => codeLines.value.map(({ text }) => text).join('\n'),
    () => {
      accepted.value = false
    },
  )

  async function read(): Promise<void> {
    trip.value = await findTrip(tripId)
    share.value = await publisher.find(tripId)
    hasChanges.value =
      trip.value !== null &&
      share.value !== null &&
      (await publisher.hasChanges(trip.value, share.value))
    session.value = sessions.load()
  }

  /** One action at a time. A second tap does nothing. */
  async function run(work: () => Promise<void>): Promise<void> {
    if (busy.value) return
    busy.value = true
    problem.value = ''
    try {
      await work()
    } catch (error) {
      if (!(error instanceof ShareStoreError)) {
        console.error('The share screen failed', error)
      }
      problem.value = messageOf(error)
    } finally {
      busy.value = false
    }
  }

  async function show(result: PublishResult | null): Promise<void> {
    await read()
    if (!result) return
    // The question stays open while the planner checks the lines.
    askToReplace.value =
      result.kind === 'newer' ||
      (askToReplace.value && result.kind === 'check-lines')
    problem.value = problemOf(result, share.value?.stop != null)
  }

  const load = () =>
    run(async () => {
      try {
        await read()
      } finally {
        loaded.value = true
      }
      await show(await publisher.resume(tripId))
      await publisher.look(tripId)
      await read()
    })

  const send = (replace: boolean) =>
    run(async () => {
      const seen = accepted.value ? codeLines.value.map(({ text }) => text) : []
      await show(await publisher.publish(tripId, { replace, seen }))
    })

  const publish = () => send(false)
  const replaceOther = () => send(true)
  const stop = () => run(async () => show(await publisher.stop(tripId)))

  const dropWaiting = () =>
    run(async () => {
      askToReplace.value = false
      await publisher.dropWaiting(tripId)
      await read()
    })

  const setSwitches = (next: ShareSwitches) =>
    run(async () => {
      await publisher.saveSwitches(tripId, next)
      await read()
    })

  const signIn = (email: string, password: string) =>
    run(async () => {
      sessions.save(await store.signIn(email, password))
      await show(await publisher.resume(tripId))
    })

  // The app also sends a waiting publish or stop by itself.
  const forget = publisher.onResult((changedTrip, result) => {
    if (changedTrip === tripId) void run(() => show(result))
  })
  onUnmounted(forget)

  return {
    trip,
    share,
    loaded,
    busy,
    problem,
    status,
    switches,
    codeLines,
    accepted,
    link,
    signedIn,
    otherPlanner,
    askToReplace,
    load,
    publish,
    stop,
    replaceOther,
    dropWaiting,
    setSwitches,
    signIn,
  }
}
