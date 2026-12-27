import { computed, onUnmounted, ref, shallowRef, type Ref } from 'vue'
import type { FullTrip } from '@/domains/trip/models/persisted'
import type { PlannedShare } from '@/domains/sharing/models/planned-share'
import {
  findCodesToCheck,
  type CodeLine,
} from '@/domains/sharing/services/code-check'
import {
  NOTHING_EXTRA,
  type PublishResult,
} from '@/domains/sharing/services/publish-service'
import { ShareStoreError } from '@/domains/sharing/services/share-store'
import type { ShareSwitches } from '@/domains/sharing/services/shared-copy'
import type { Sharing } from '@/domains/sharing/sharing'

export type ShareStatus =
  | 'not-shared'
  | 'published'
  | 'changed'
  | 'waiting'
  | 'stopping'
  | 'stopped'

const WAITING =
  'This publish did not arrive yet. Tabiki keeps it and sends it when the server answers.'
const UNEXPECTED = 'Tabiki could not do this. Try again.'

const messageOf = (error: unknown): string =>
  error instanceof ShareStoreError ? error.message : UNEXPECTED

function problemOf(result: PublishResult, isStop: boolean): string {
  switch (result.kind) {
    case 'waiting':
      // The status already says in plain words that the stop waits.
      return isStop ? '' : WAITING
    case 'too-large':
      return new ShareStoreError('too-large').message
    case 'sign-in-needed':
      return new ShareStoreError('sign-in-needed').message
    default:
      return ''
  }
}

/** The state and the actions of the share screen for one trip. */
export function useShareScreen(
  tripId: string,
  { publisher, store, sessions }: Sharing,
  findTrip: (tripId: string) => Promise<FullTrip | null>,
) {
  const trip = shallowRef<FullTrip | null>(null)
  const share = shallowRef<PlannedShare | null>(null)
  const loaded = ref(false)
  const busy = ref(false)
  const problem = ref('')
  const hasChanges = ref(false)
  const askToReplace = ref(false)
  const signedIn = ref(sessions.load() !== null)

  const switches = computed(() => share.value?.switches ?? NOTHING_EXTRA)
  const codeLines = computed<readonly CodeLine[]>(() => {
    if (!trip.value) return []
    const checked = new Set(share.value?.checkedLines)
    return findCodesToCheck(trip.value, switches.value).filter(
      ({ text }) => !checked.has(text),
    )
  })
  const link = computed(() =>
    share.value?.published && !share.value.stop
      ? `${window.location.origin}/s#${share.value.linkSecret}`
      : null,
  )
  const status = computed<ShareStatus>(() => {
    if (share.value?.stop === 'done') return 'stopped'
    if (share.value?.stop === 'waiting') return 'stopping'
    if (share.value?.pending ?? share.value?.queued) return 'waiting'
    if (!share.value?.published) return 'not-shared'
    return hasChanges.value ? 'changed' : 'published'
  })

  async function read(): Promise<void> {
    trip.value = await findTrip(tripId)
    share.value = await publisher.find(tripId)
    hasChanges.value =
      trip.value !== null &&
      share.value !== null &&
      (await publisher.hasChanges(trip.value, share.value))
    signedIn.value = sessions.load() !== null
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
    askToReplace.value = result.kind === 'newer'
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
    })

  const publish = () =>
    run(async () => {
      await publisher.saveCheckedLines(
        tripId,
        codeLines.value.map(({ text }) => text),
      )
      await show(await publisher.publish(tripId))
    })

  const stop = () => run(async () => show(await publisher.stop(tripId)))

  const replaceOther = () =>
    run(async () => {
      askToReplace.value = false
      await show(await publisher.publish(tripId, { replace: true }))
    })

  const keepOther = () =>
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
    link,
    signedIn,
    askToReplace: askToReplace as Readonly<Ref<boolean>>,
    load,
    publish,
    stop,
    replaceOther,
    keepOther,
    setSwitches,
    signIn,
  }
}
