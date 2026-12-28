<script setup lang="ts">
import { computed, inject, onMounted, ref, shallowRef, watch } from 'vue'
import { useNow } from '@/domains/today/composables/use-now'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { FollowedTripRepository } from '@/domains/sharing/repositories/FollowedTripRepository'
import type { FollowedTrip } from '@/domains/sharing/models/followed-trip'
import {
  tellFollowedChange,
  useFollowedChanges,
} from '@/domains/sharing/followed-changes'
import { useMomentWords } from '@/domains/sharing/composables/use-moment-words'
import { checkFollowedTrip } from '@/domains/sharing/keep-following'
import type { OpenProblem } from '@/domains/sharing/services/open-service'
import { SHARING_KEY, sharingFor } from '@/domains/sharing/sharing'
import { linkFor } from '@/domains/sharing/link-address'
import FollowedTripFrame from '@/domains/sharing/components/FollowedTripFrame.vue'

const props = defineProps<{ db: ISqliteAdapter; tripId: string }>()

const followed = shallowRef<FollowedTrip | null>(null)
/** Until then, the bar only keeps its room. */
const isRead = ref(false)
const copied = ref('')
const timeOf = useMomentWords()

const times = computed(() => {
  const { publishedAt, checkedAt } = followed.value ?? {}
  return [
    publishedAt && `Published ${timeOf(publishedAt)}.`,
    checkedAt && `Checked ${timeOf(checkedAt)}.`,
  ]
    .filter(Boolean)
    .join(' ')
})

const SAVED = 'You see the saved copy.'
const PROBLEMS: Readonly<Partial<Record<OpenProblem, string>>> = {
  offline: `No signal. ${SAVED}`,
  unavailable: `The server cannot answer now. ${SAVED}`,
  'not-online': `This trip is not online. ${SAVED}`,
  damaged: `The new version did not open. ${SAVED}`,
  'phone-full': `This phone is full. Free some space for the new version. ${SAVED}`,
  'not-saved': `This phone could not save the new version. ${SAVED}`,
  'newer-format': 'Update Tabiki to see the new version.',
}

const sharing = inject(SHARING_KEY, null) ?? sharingFor(props.db)
const isChecking = ref(false)
const answer = ref('')

const read = async () => {
  const wasHere = followed.value !== null
  followed.value = await new FollowedTripRepository(props.db).find(props.tripId)
  isRead.value = true
  // Another window took the trip away, and the page around this bar still shows it.
  if (wasHere && !followed.value) tellFollowedChange(props.tripId, 'removed')
}

async function checkNow(): Promise<void> {
  if (!sharing || isChecking.value) return
  isChecking.value = true
  answer.value = ''
  try {
    const result = await checkFollowedTrip(sharing.opener, props.tripId)
    if (result.kind === 'updated') answer.value = 'You see the new version.'
    if (result.kind === 'same') answer.value = 'You have the latest version.'
    if (result.kind === 'kept') {
      answer.value = PROBLEMS[result.problem] ?? SAVED
    }
    await read()
  } catch (error) {
    console.error('Tabiki could not check the shared trip', error)
    answer.value = SAVED
  } finally {
    isChecking.value = false
  }
}

async function copy(): Promise<void> {
  if (!followed.value) return
  try {
    await navigator.clipboard.writeText(linkFor(followed.value.linkSecret))
    copied.value = 'Copied'
  } catch {
    copied.value = 'Copy the link from the chat.'
  }
}

onMounted(read)
// The app checks by itself too, and that changes only the time of the last check.
watch(useNow(), read)
useFollowedChanges((tripId) => {
  if (tripId === props.tripId) void read()
})
</script>

<template>
  <FollowedTripFrame
    v-if="followed || !isRead"
    :trip-id="tripId"
    :link-secret="followed?.linkSecret"
    :times="times"
    :answer="answer"
    :copied="copied"
    :can-check="sharing !== null"
    :is-checking="isChecking"
    @check="checkNow"
    @copy="copy"
  />
</template>
