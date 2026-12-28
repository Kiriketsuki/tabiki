<script setup lang="ts">
import { computed, inject, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { storageAdvice } from '@/shared/db/storage-full'
import { useNoTouch } from '@/shared/use-no-touch'
import type { FullTrip } from '@/domains/trip/models/persisted'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { useTestDayStore } from '@/domains/today/stores/test-day-store'
import { useShareStatus } from '@/domains/sharing/composables/use-share-status'
import { isFollowedTripId } from '@/domains/sharing/models/followed-trip'
import {
  GROUP_GETS_LATER,
  GROUP_HAS_NEW,
  GROUP_SEES_OLD,
} from '@/domains/sharing/group-words'
import { SHARING_KEY, sharingFor } from '@/domains/sharing/sharing'

const props = defineProps<{ trip: FullTrip }>()
/** True while one tap can send the plan. The bar of the page offers the same tap. */
const canSend = defineModel<boolean>('canSend', { default: false })

const THANKS_MS = 6_000

const router = useRouter()
const db = inject(DB_KEY, null)
const sharing = inject(SHARING_KEY, null) ?? (db ? sharingFor(db) : null)
const testDay = useTestDayStore()
const { status, isWaitingForThis, read } = useShareStatus(
  sharing,
  () => props.trip,
)

const isSending = ref(false)
const problem = ref('')
const isDone = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

function sayDone(): void {
  clearTimeout(timer)
  isDone.value = true
  timer = setTimeout(() => (isDone.value = false), THANKS_MS)
}

const forget = sharing?.publisher.onResult((tripId, { kind }) => {
  if (tripId === props.trip.trip.id && kind === 'published') sayDone()
})
onUnmounted(() => {
  clearTimeout(timer)
  forget?.()
})

const state = computed<'old' | 'later' | 'new' | null>(() => {
  const isQuiet =
    isFollowedTripId(props.trip.trip.id) ||
    testDay.test !== undefined ||
    testDay.isQuestionOpen
  if (isQuiet) return null
  switch (status.value) {
    case 'changed':
      return 'old'
    case 'waiting':
      return isWaitingForThis.value ? 'later' : 'old'
    case 'published':
      return isDone.value ? 'new' : null
    default:
      return null
  }
})
const shown = useNoTouch(() => state.value)
watch(shown, (now) => (canSend.value = now === 'old'), { immediate: true })
onUnmounted(() => (canSend.value = false))

/**
 * One tap sends the trip with the saved switches. A question needs the share screen.
 * It gives the words for the result, or nothing when the share screen opens.
 */
async function send(): Promise<string | undefined> {
  if (!sharing || isSending.value) return undefined
  isSending.value = true
  problem.value = ''
  const { id, slug } = props.trip.trip
  try {
    const { kind } = await sharing.publisher.publish(id, {
      planner: sharing.sessions.load()?.plannerId,
    })
    if (kind === 'published') {
      sayDone()
      return GROUP_HAS_NEW
    }
    if (kind === 'waiting') return GROUP_GETS_LATER
    if (kind !== 'replaced') {
      await router.push({ name: 'share', params: { slug } })
    }
    return undefined
  } catch (error) {
    console.error('Tabiki could not send the change', error)
    problem.value =
      storageAdvice(error) ?? 'Tabiki could not send the change. Try again.'
    return problem.value
  } finally {
    isSending.value = false
    await read()
  }
}
defineExpose({ send })
</script>

<template>
  <div class="send-change" aria-live="polite">
    <template v-if="shown === 'old'">
      <span>{{ GROUP_SEES_OLD }}</span>
      <button
        type="button"
        class="today-link"
        :disabled="isSending"
        @click="send"
      >
        Send the change
      </button>
      <span v-if="problem" role="alert">{{ problem }}</span>
    </template>
    <span v-else-if="shown === 'later'">{{ GROUP_GETS_LATER }}</span>
    <span v-else-if="shown === 'new'">{{ GROUP_HAS_NEW }}</span>
  </div>
</template>

<style scoped>
.send-change {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 var(--paper-gap);
  font: var(--paper-small);
}

.send-change > span:only-child {
  padding-block: var(--paper-gap);
}

.send-change [role='alert'] {
  flex-basis: 100%;
  color: var(--paper-pen);
}
</style>
