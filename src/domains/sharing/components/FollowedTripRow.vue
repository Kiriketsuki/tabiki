<script setup lang="ts">
import { computed, inject, onMounted, ref, shallowRef } from 'vue'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { FollowedTripRepository } from '@/domains/sharing/repositories/FollowedTripRepository'
import type { FollowedTrip } from '@/domains/sharing/models/followed-trip'
import { useFollowedChanges } from '@/domains/sharing/followed-changes'
import { checkFollowedTrip } from '@/domains/sharing/keep-following'
import type { OpenProblem } from '@/domains/sharing/services/open-service'
import { SHARING_KEY, sharingFor } from '@/domains/sharing/sharing'
import { linkFor } from '@/domains/sharing/link-address'
import { isIosBrowser, isOnHomeScreen } from '@/shared/install-prompt'

const props = defineProps<{ db: ISqliteAdapter; tripId: string }>()

const HIDDEN_KEY = 'tabiki:home-screen-hint-hidden'

const followed = shallowRef<FollowedTrip | null>(null)
const copied = ref('')
// Safari and an app on the home screen do not share their data, and Safari deletes
// the data of a page after seven days without a visit.
const showsSteps = ref(isIosBrowser() && !isOnHomeScreen() && !isHidden())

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

function timeOf(iso: string): string {
  const time = new Date(iso)
  const isToday = time.toDateString() === new Date().toDateString()
  return time.toLocaleString(undefined, {
    ...(isToday ? {} : { day: 'numeric', month: 'short' }),
    hour: '2-digit',
    minute: '2-digit',
  })
}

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
  followed.value = await new FollowedTripRepository(props.db).find(props.tripId)
}

async function checkNow(): Promise<void> {
  if (!sharing || isChecking.value) return
  isChecking.value = true
  answer.value = ''
  try {
    const result = await checkFollowedTrip(sharing.opener, props.tripId)
    if (result.kind === 'updated') answer.value = 'You see the new version.'
    if (result.kind === 'removed')
      answer.value = 'This trip is not on this phone any more.'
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
  margin: var(--space-3) var(--space-3) 0;
  padding: var(--space-1) var(--space-3);
  border: 1px solid var(--color-rule);
  border-radius: var(--radius-card);
  background: var(--color-card);
  color: var(--color-ink);
}

.followed-row__top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.followed-row__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--space-4);
}

.followed-row__answer:not(:empty) {
  padding-bottom: var(--space-2);
}

.followed-row button {
  min-height: var(--tap-target);
  padding: var(--space-2) 0;
  color: var(--color-ink);
  font: inherit;
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 0.2em;
  cursor: pointer;
}

.followed-row__steps {
  border-top: 1px dashed var(--color-rule);
}

.followed-row__steps summary {
  min-height: var(--tap-target);
  padding: var(--space-2) 0;
  font-weight: 600;
  cursor: pointer;
}

.followed-row__steps ol {
  margin: var(--space-2) 0;
  padding-left: var(--space-5);
  list-style: decimal;
}

.followed-row__steps li + li {
  margin-top: var(--space-1);
}
</style>
