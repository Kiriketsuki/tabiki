<script setup lang="ts">
import { computed, ref } from 'vue'
import { browserThatForgets } from '@/app/lost-trips'
import type { FullTrip } from '@/domains/trip/models/persisted'
import {
  backupDue,
  backupTurns,
  lastBackup,
  lastContents,
} from '../adapters/backup-file'

const props = defineProps<{ trip: FullTrip }>()

const HIDDEN_KEY = 'tabiki:lost-trips-hint-hidden'
/** A trip with less is quick to make again. */
const ENOUGH_STOPS = 3

const browser = ref<string | null>(null)
void browserThatForgets().then((name) => (browser.value = name))

const isHidden = ref(readHidden())

function readHidden(): boolean {
  try {
    return localStorage.getItem(HIDDEN_KEY) !== null
  } catch {
    return false
  }
}

function hide(): void {
  isHidden.value = true
  try {
    localStorage.setItem(HIDDEN_KEY, '1')
  } catch {
    // Without storage, the line comes back at the next visit.
  }
}

/** After a week, the reminder in the list of the trips takes over. */
const needsBackup = computed(() => {
  // A new backup changes the answer.
  void backupTurns.value
  const last = lastBackup()
  if (last === null) return true
  const contents = lastContents()
  return (
    !backupDue(last) &&
    contents !== null &&
    !contents.some(({ id }) => id === props.trip.trip.id)
  )
})

const isShown = computed(
  () =>
    browser.value !== null &&
    !isHidden.value &&
    needsBackup.value &&
    (props.trip.items.length >= ENOUGH_STOPS || !!props.trip.bookings?.length),
)
</script>

<template>
  <p v-if="isShown" class="lost-trip-line">
    <span>
      {{ browser }} can delete your trips after some weeks without a visit, so
      save a backup.
    </span>
    <RouterLink to="/settings">Save a backup</RouterLink>
    <button type="button" @click="hide">Hide this</button>
  </p>
</template>

<style scoped>
.lost-trip-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 var(--paper-margin);
  padding-inline: var(--paper-margin);
  color: var(--paper-quiet);
  font: var(--paper-small);
}

.lost-trip-line > span {
  flex-basis: 100%;
}

.lost-trip-line :is(a, button) {
  align-content: center;
  min-block-size: var(--paper-hit);
  color: var(--paper-ink);
  text-decoration: underline;
  text-underline-offset: var(--paper-unit);
}
</style>
