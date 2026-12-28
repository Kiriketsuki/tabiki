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
import AppWindowHint from '@/domains/sharing/components/AppWindowHint.vue'
import { isOnHomeScreen, isSafariOnPhone } from '@/app/home-screen'

const props = defineProps<{ db: ISqliteAdapter; tripId: string }>()

const HIDDEN_KEY = 'tabiki:home-screen-hint-hidden'

const followed = shallowRef<FollowedTrip | null>(null)
const copied = ref('')
// Safari and an app on the home screen do not share their data, and Safari deletes
// the data of a page after seven days without a visit.
const showsSteps = ref(
  isSafariOnPhone(navigator) && !isOnHomeScreen() && !isHidden(),
)

function isHidden(): boolean {
  try {
    return localStorage.getItem(HIDDEN_KEY) !== null
  } catch {
    return false
  }
}

function hideSteps(): void {
  showsSteps.value = false
  try {
    localStorage.setItem(HIDDEN_KEY, '1')
  } catch {
    // Without storage, the steps come back at the next visit.
  }
}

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
  <section v-if="followed" class="followed-row" aria-label="Shared trip">
    <div class="followed-row__top">
      <span>{{ times }}</span>
      <span class="followed-row__actions">
        <button
          v-if="sharing"
          type="button"
          :disabled="isChecking"
          @click="checkNow"
        >
          {{ isChecking ? 'Checking…' : 'Check now' }}
        </button>
        <button type="button" @click="copy">
          <span aria-live="polite">{{ copied || 'Copy link' }}</span>
        </button>
      </span>
    </div>
    <p role="status" class="followed-row__answer">{{ answer }}</p>
    <AppWindowHint :trip-id="tripId" :link="linkFor(followed.linkSecret)" />
    <details v-if="showsSteps" class="followed-row__steps">
      <summary>Keep this trip for flight mode</summary>
      <ol>
        <li>Tap <strong>Copy link</strong> above.</li>
        <li>
          In Safari, tap the share button and then
          <strong>Add to Home Screen</strong>.
        </li>
        <li>
          Open Tabiki from your home screen, tap
          <strong>Open a shared trip</strong> and paste the link.
        </li>
      </ol>
      <button type="button" @click="hideSteps">Hide these steps</button>
    </details>
  </section>
</template>

<style scoped>
.followed-row {
  margin-inline: var(--paper-margin);
  border-block-end: var(--paper-line);
  color: var(--paper-ink);
}

.followed-row__top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0 var(--paper-gap);
}

.followed-row__top > span:first-child {
  font: var(--paper-small);
  color: var(--paper-quiet);
}

.followed-row__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--paper-margin);
}

.followed-row__answer:not(:empty) {
  padding-block-end: var(--paper-gap);
}

.followed-row button {
  min-block-size: var(--paper-hit);
  color: inherit;
  text-decoration: underline;
  text-underline-offset: 0.2em;
  cursor: pointer;
}

.followed-row__steps {
  border-block-start: var(--paper-fold);
}

.followed-row__steps summary {
  align-content: center;
  min-block-size: var(--paper-hit);
  cursor: pointer;
}

.followed-row__steps ol {
  display: grid;
  gap: var(--paper-unit);
  padding-inline-start: var(--paper-section);
  list-style: decimal;
}
</style>
