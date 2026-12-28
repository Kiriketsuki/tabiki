<script setup lang="ts">
import { computed, ref } from 'vue'
import { browserThatForgets } from '@/app/lost-trips'
import { isUntouchedExample } from '@/domains/trip/example-trip'
import type { FullTrip } from '@/domains/trip/models/persisted'
import { tripsDeletedAt } from '@/shared/db/delete-traces'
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

/**
 * True when no backup holds the trip. A change after the backup counts only after a week,
 * as in the reminder of the list. The line would else come back with each new stop.
 */
const needsBackup = computed(() => {
  // A new backup changes the answer.
  void backupTurns.value
  const last = lastBackup()
  if (last === null || last < tripsDeletedAt()) return true
  const { id, updated_at } = props.trip.trip
  const contents = lastContents()
  // A backup of an older version of Tabiki has no list, so nobody knows its trips.
  if (!contents) return backupDue(last)
  const copy = contents.find((trip) => trip.id === id)
  return !copy || (backupDue(last) && copy.date !== updated_at)
})

const isShown = computed(
  () =>
    browser.value !== null &&
    !isUntouchedExample(props.trip.trip) &&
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
