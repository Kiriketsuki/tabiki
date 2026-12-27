<script setup lang="ts">
import { computed, inject, onMounted, ref, shallowRef } from 'vue'
import { DialogTitle } from '@headlessui/vue'
import { storageAdvice } from '@/shared/db/storage-full'
import { useBudgetStore } from '@/domains/budget/stores/budget-store'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { requireUnchanged } from '@/domains/trip-data/services/unchanged-trip'
import { saveBackup } from '@/domains/trip-data/adapters/backup-file'
import { TestDayOpenError } from '@/domains/trip-data/services/test-day-open-error'
import {
  MapBusy,
  forgetTripMap,
  hasMapRecord,
  withMapAccess,
} from '@/domains/map/services/saved-map'
import { useMapCoreStore } from '@/domains/map/stores/use-map-core'
import { usePreferencesStore } from '@/shared/stores/preferences-store'
import { linkOfTrip, type LinkOfTrip } from '@/domains/sharing/link-of-trip'
import { TripRepository } from '../repositories/TripRepository'
import type { FullTrip } from '../models/persisted'

const props = defineProps<{ trip: FullTrip }>()
const emit = defineEmits<{ keep: []; deleted: []; busy: [value: boolean] }>()
const db = inject(DB_KEY)
const core = useMapCoreStore()
const preferences = usePreferencesStore()
const budget = useBudgetStore()
const keep = ref<HTMLButtonElement>()
const action = ref<'backup' | 'delete' | null>(null)
const notice = ref('')
const error = ref('')
const removed = ref(false)
const changed = 'This trip changed. Open it again and check the details.'
const id = props.trip.trip.id
const hasMap = hasMapRecord(id)

const link = shallowRef<LinkOfTrip | null>(null)

onMounted(async () => {
  keep.value?.focus()
  if (!db) return
  try {
    link.value = await linkOfTrip(db, id)
  } catch (reason) {
    // The app still stops the link later, because the trip is gone then.
    console.error('Tabiki could not read the link of this trip', reason)
  }
})

function count(n: number, word: string) {
  return n + ' ' + word + (n === 1 ? '' : 's')
}
const contents = computed(() => {
  const { days, items, bookings, booking_attachments: files } = props.trip
  return new Intl.ListFormat('en-GB').format([
    count(days.length, 'day'),
    count(items.length, 'stop'),
    count(bookings?.length ?? 0, 'booking'),
    count(files?.length ?? 0, 'file'),
    ...(hasMap ? ['the saved map'] : []),
  ])
})

function start(next: typeof action.value) {
  action.value = next
  emit('busy', !!next)
  if (next) error.value = notice.value = ''
}

async function backup() {
  if (!db || action.value) return
  start('backup')
  try {
    const { BackupService } =
      await import('@/domains/trip-data/services/backup-service')
    const archive = await new BackupService(db).createForTrip(id)
    const result = await saveBackup(archive, 'trip')
    notice.value =
      result === 'cancelled'
        ? 'You cancelled the backup. Your trip is still here.'
        : result === 'download'
          ? 'Check your downloads for the backup before you delete this trip.'
          : 'Check that you saved the backup before you delete this trip.'
  } catch (reason) {
    error.value =
      storageAdvice(reason) ??
      (reason instanceof TestDayOpenError
        ? reason.message
        : 'Tabiki could not back up the whole trip. Check your files and try again.')
  } finally {
    start(null)
  }
}

async function remove() {
  if (!db || action.value) return
  start('delete')
  const trips = new TripRepository(db)
  try {
    await withMapAccess(id, async () => {
      if (!removed.value) {
        if (!hasMap && hasMapRecord(id)) throw new Error(changed)
        await trips.delete(id, requireUnchanged(props.trip, changed))
        removed.value = true
        link.value?.end()
        preferences.forgetTrip(id)
        if (budget.plan?.trip_id === id) {
          budget.$patch({
            plan: null,
            categories: [],
            summary: null,
            error: null,
          })
        }
      } else if (await trips.findById(id)) {
        // A new import in another tab owns this name now.
        return
      }
      core.forgetViewport(id)
      await forgetTripMap(id)
    })
    emit('deleted')
  } catch (reason) {
    if (removed.value)
      error.value =
        'Tabiki deleted the trip but could not remove all its map files. Try again.'
    else if (reason instanceof MapBusy)
      error.value =
        'The map is still saving. Wait for it to finish or cancel the save first.'
    else if (reason instanceof Error && reason.message === changed)
      error.value = changed
    else
      error.value =
        storageAdvice(reason) ??
        'Tabiki could not delete this trip. Open it again and try again.'
  } finally {
    start(null)
  }
}

defineExpose({ removed })
</script>

<template>
  <DialogTitle class="new-trip-modal__title">
    Delete “{{ trip.trip.name }}”?
  </DialogTitle>
  <p class="contents">This will delete {{ contents }}.</p>
  <p v-if="link?.waitsForSignIn" role="alert">
    Your group can still open the link after you delete this trip. Only
    {{ link.waitsForSignIn }} can end it. Sign in on the share screen first.
  </p>
  <p v-else-if="link">The link for your group ends too.</p>
  <p>You cannot undo this.</p>
  <div v-if="!removed" class="backup">
    <button type="button" :disabled="!!action" @click="backup">
      {{ action === 'backup' ? 'Making a backup…' : 'Back up first' }}
    </button>
    <p role="status">
      {{ notice || 'Save a copy of this trip and its files.' }}
    </p>
  </div>
  <p v-if="error" role="alert" class="new-trip-modal__error">{{ error }}</p>
  <div class="new-trip-modal__actions">
    <button
      ref="keep"
      type="button"
      class="new-trip-modal__btn new-trip-modal__btn--ghost"
      :disabled="!!action"
      @click="removed ? emit('deleted') : emit('keep')"
    >
      {{ removed ? 'Your trips' : 'Keep trip' }}
    </button>
    <button
      type="button"
      class="new-trip-modal__btn danger"
      :disabled="!!action"
      @click="remove"
    >
      {{
        action === 'delete'
          ? 'Deleting…'
          : removed
            ? 'Try again'
            : 'Delete trip'
      }}
    </button>
  </div>
</template>

<style scoped>
.contents {
  margin: var(--space-3) 0 var(--space-2);
}
.backup {
  margin: var(--space-4) 0;
  padding: var(--space-2) 0 var(--space-3);
  border-block: 1px dashed var(--color-rule);
}
.backup button {
  color: var(--color-accent-primary);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 0.2em;
}
.backup p {
  color: var(--color-ink-dim);
  font-size: var(--text-sm);
}
button {
  cursor: pointer;
  min-height: var(--tap-target);
}
.danger {
  background: var(--color-accent-danger);
  color: var(--color-on-accent);
}
.new-trip-modal__actions {
  flex-wrap: wrap;
}
.new-trip-modal__actions button {
  flex: 1 0 auto;
}
</style>
