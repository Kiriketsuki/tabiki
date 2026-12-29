import { computed, onUnmounted, ref, shallowRef, watch } from 'vue'
import { storageAdvice } from '@/shared/db/storage-full'
import type { FullTrip } from '@/domains/trip/models/persisted'
import {
  isFromOther,
  isUnchecked,
  isMaybeOpen,
  isWaiting,
  lastPublished,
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
import { linkFor } from '@/domains/sharing/link-address'
import { shareStatusOf } from '@/domains/sharing/services/share-status'
import { ShareStoreError } from '@/domains/sharing/services/share-store'
import {
  buildSharedCopy,
  type ShareSwitches,
} from '@/domains/sharing/services/shared-copy'
import { ActsClosedError } from '@/domains/sharing/services/act-gate'
import type { Sharing } from '@/domains/sharing/sharing'
import { cleanName } from '@/domains/sharing/planner-name'

const CANNOT_STOP =
  'This account cannot stop the link. Sign in with the account that published it.'
const WAITING =
  'Tabiki keeps this publish on the phone and tries again by itself.'
const NEW_LINES =
  'Tabiki sent nothing, because the trip has new lines to check. Look at them and publish again.'
const NOT_DROPPED =
  'Tabiki could not drop the publish, because the server did not answer. Check the signal and try again.'
const TEST_DAY =
  'A test day changed the plan of this trip, so Tabiki sent nothing. End the test day and choose which plan to keep. Then publish again.'
const UNEXPECTED = 'Tabiki could not do this. Try again.'

const messageOf = (error: unknown): string =>
  error instanceof ShareStoreError || error instanceof ActsClosedError
    ? error.message
    : (storageAdvice(error) ?? UNEXPECTED)

function problemOf(result: PublishResult, isStop: boolean): string {
  switch (result.kind) {
    case 'waiting':
      if (
        result.reason === 'still-signed-in' ||
        result.reason === 'phone-choice'
      )
        return new ShareStoreError(result.reason).message
      // The status already says in plain words that the stop waits.
      return isStop ? '' : WAITING
    case 'check-lines':
      return NEW_LINES
    case 'test-day':
      return TEST_DAY
    case 'other-sign-in':
      return `${result.email} is signed in on this phone now. Tabiki changed nothing. Look at the screen again before you go on.`
    case 'sign-in-needed':
      // The status already asks for the sign-in.
      return isStop ? '' : new ShareStoreError(result.kind).message
    case 'not-a-planner':
      return isStop ? CANNOT_STOP : new ShareStoreError(result.kind).message
    case 'too-large':
      return new ShareStoreError(result.kind).message
    default:
      return ''
  }
}

/** Changes with each act and with each answer of the server, in any window. */
const stateOf = (share: PlannedShare | null): string =>
  JSON.stringify(
    share && [
      share.linkSecret,
      share.ticket,
      share.version,
      share.serverMark,
      share.stop,
      share.queued !== null,
    ],
  )

/** The state and the actions of the share screen for one trip. */
export function useShareScreen(
  tripId: string,
  { publisher, store, sessions, windows }: Sharing,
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
  const savedName = computed(() => switches.value.plannerName ?? '')
  /** The text in the field. It can be newer than the saved name. */
  const plannerName = ref('')
  watch(savedName, (now, before) => {
    if (plannerName.value === before) plannerName.value = now
  })
  const withName = (next: ShareSwitches): ShareSwitches => ({
    ...next,
    plannerName: cleanName(plannerName.value) || undefined,
  })
  /** A new name counts before the person leaves the field, so one tap publishes it. */
  const hasNewName = computed(
    () => cleanName(plannerName.value) !== savedName.value,
  )
  const status = computed(() =>
    shareStatusOf(share.value, hasChanges.value || hasNewName.value),
  )
  const planner = computed(() => session.value?.email ?? null)
  /** Each tap carries the planner on the screen. */
  const shownPlanner = () => session.value?.plannerId
  const publishedAt = computed(() =>
    share.value ? (lastPublished(share.value)?.at ?? null) : null,
  )
  /** The group can see the trip, or could do it in a moment. */
  const canStop = computed(
    () =>
      share.value !== null &&
      share.value.stop === null &&
      isMaybeOpen(share.value),
  )
  /** The next planner can drop work that the server never took. */
  const canDrop = computed(
    () =>
      otherPlanner.value !== null &&
      (status.value === 'waiting' || share.value?.version === 0),
  )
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
    share.value &&
    share.value.version > 0 &&
    !share.value.stop &&
    !isUnchecked(share.value)
      ? linkFor(share.value.linkSecret)
      : null,
  )
  // A new line needs a new look.
  watch(
    () => codeLines.value.map(({ text }) => text).join('\n'),
    () => {
      accepted.value = false
    },
  )

  let reads = 0
  /** Returns true when the share is not the one that the screen showed before. */
  async function read(): Promise<boolean> {
    reads += 1
    const turn = reads
    const nextTrip = await findTrip(tripId)
    const nextShare = await publisher.find(tripId)
    const isChanged =
      nextTrip !== null &&
      nextShare !== null &&
      (await publisher.hasChanges(nextTrip, nextShare))
    // A newer read knows more.
    if (turn !== reads) return false
    const isOther = stateOf(share.value) !== stateOf(nextShare)
    trip.value = nextTrip
    share.value = nextShare
    hasChanges.value = isChanged
    session.value = sessions.load()
    return isOther
  }

  /** Another window changed the share while this one was busy. */
  let isOutdated = false

  /** It does not count as an action, because a tap can come in the same moment. */
  function readAgain(): void {
    isOutdated = !loaded.value || busy.value
    if (isOutdated) return
    read()
      .then((isOther) => {
        if (!isOther) return
        // These belong to the last tap here, and another window went on since then.
        problem.value = ''
        askToReplace.value = false
      })
      .catch((error: unknown) => {
        console.error('The share screen could not read again', error)
      })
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
      if (isOutdated) readAgain()
    }
  }

  async function show(result: PublishResult | null): Promise<void> {
    await read()
    if (!result) return
    // Another window can have finished the work since this answer.
    const now = share.value
    const isStop = now !== null && now.stop !== null
    const isStillOpen = now !== null && !isStop && isFromOther(now)
    // The question stays open while the planner checks the lines.
    askToReplace.value =
      isStillOpen &&
      (result.kind === 'newer' ||
        (askToReplace.value && result.kind === 'check-lines'))
    const isOver =
      result.kind === 'waiting' &&
      result.reason !== 'still-signed-in' &&
      result.reason !== 'phone-choice' &&
      now !== null &&
      !isWaiting(now)
    problem.value = isOver ? '' : problemOf(result, isStop)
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
      // The tap also leaves the field of the name, so its save comes first.
      await nameSave
      const seen = accepted.value ? codeLines.value.map(({ text }) => text) : []
      // Another window can have changed the switches. The screen that got the tap wins.
      const options = {
        switches: withName(switches.value),
        planner: shownPlanner(),
        replace,
        seen,
      }
      await show(await publisher.publish(tripId, options))
    })

  const publish = () => send(false)
  const replaceOther = () => send(true)
  const stop = () =>
    run(async () => show(await publisher.stop(tripId, shownPlanner())))

  const dropWaiting = () =>
    run(async () => {
      askToReplace.value = false
      const result = await publisher.dropWaiting(tripId, shownPlanner())
      await show(result)
      if (result?.kind === 'waiting') problem.value = NOT_DROPPED
    })

  const newLink = () =>
    run(async () => {
      // The new link can go to other people, so the lines need a new look.
      accepted.value = false
      await publisher.newLink(tripId)
      await read()
    })

  const setSwitches = (next: ShareSwitches) =>
    run(async () => {
      await nameSave
      await publisher.saveSwitches(tripId, next)
      await read()
    })

  let nameSave: Promise<void> = Promise.resolve()
  /** It does not count as an action, because a tap on a button can cause it. */
  function savePlannerName(): void {
    plannerName.value = cleanName(plannerName.value)
    if (plannerName.value === savedName.value) return
    nameSave = publisher
      .savePlannerName(tripId, plannerName.value)
      .then(async () => void (await read()))
      .catch((error: unknown) => {
        console.error('Tabiki could not save the name for the group', error)
        problem.value = messageOf(error)
      })
  }

  const signIn = (email: string, password: string) =>
    run(async () => {
      const next = store.signIn(email, password)
      if (sessions.change) await sessions.change(next)
      else sessions.save(await next)
      await show(await publisher.resume(tripId))
    })

  const signOut = () =>
    run(async () => {
      askToReplace.value = false
      await show(await publisher.signOut(shownPlanner()))
    })

  // Another window can change the switches while this one is out of sight.
  const comeBack = () => {
    if (document.visibilityState === 'visible') readAgain()
  }
  const forgetWindows = windows.listen((changedTrip) => {
    if (changedTrip === tripId) readAgain()
  })
  document.addEventListener('visibilitychange', comeBack)
  window.addEventListener('focus', comeBack)

  // The app also sends a waiting publish or stop by itself.
  const forget = publisher.onResult((changedTrip, result) => {
    if (changedTrip === tripId) void run(() => show(result))
  })
  onUnmounted(() => {
    forget()
    forgetWindows()
    document.removeEventListener('visibilitychange', comeBack)
    window.removeEventListener('focus', comeBack)
  })

  return {
    trip,
    loaded,
    busy,
    problem,
    status,
    switches,
    plannerName,
    savePlannerName,
    codeLines,
    accepted,
    link,
    planner,
    publishedAt,
    canStop,
    otherPlanner,
    canDrop,
    askToReplace,
    load,
    publish,
    stop,
    replaceOther,
    dropWaiting,
    newLink,
    setSwitches,
    signIn,
    signOut,
  }
}
