<script setup lang="ts">
import { inject, ref, shallowRef } from 'vue'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { BackupError } from '@/domains/trip-data/adapters/backup-archive'
import { BackupService } from '@/domains/trip-data/services/backup-service'
import {
  isComplete,
  type Moved,
} from '@/domains/trip-data/services/moved-amounts'
import { storageAdvice } from '@/shared/db/storage-full'
import { logger } from '@/shared/logger'

const emit = defineEmits<{ moved: []; done: [] }>()

const db = inject(DB_KEY, null)
const picker = ref<HTMLInputElement>()
const busy = ref(false)
const error = ref('')
const moved = shallowRef<Moved>()

const ROWS = [
  { key: 'trips', label: 'Trips' },
  { key: 'stops', label: 'Stops' },
  { key: 'bookings', label: 'Bookings' },
  { key: 'files', label: 'Files' },
] as const

async function open() {
  const file = picker.value?.files?.[0]
  if (!db || !file || busy.value) return
  busy.value = true
  error.value = ''
  try {
    const archive = new Uint8Array(await file.arrayBuffer())
    // This page shows only while the app is empty, so no trip can differ.
    moved.value = await new BackupService(db).moveIn(archive, () => false)
    emit('moved')
  } catch (reason) {
    logger.error('[move] the trips did not come over', reason)
    error.value =
      storageAdvice(reason) ??
      (reason instanceof BackupError
        ? reason.message
        : 'Tabiki could not open this backup. Your trips in the browser are safe. Check the ZIP file, then try again.')
  } finally {
    if (picker.value) picker.value.value = ''
    busy.value = false
  }
}
</script>

<template>
  <section class="move-in" aria-labelledby="move-in-title">
    <template v-if="moved">
      <h2 id="move-in-title" class="move-in__title">
        {{
          isComplete(moved)
            ? 'Your trips are here'
            : 'Something is missing here'
        }}
      </h2>
      <table class="move-in__table">
        <thead>
          <tr>
            <td></td>
            <th scope="col">Backup</th>
            <th scope="col">This app</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="{ key, label } in ROWS" :key="key">
            <th scope="row">{{ label }}</th>
            <td>{{ moved.inBackup[key] }}</td>
            <td>{{ moved.inApp[key] }}</td>
          </tr>
        </tbody>
      </table>
      <p v-if="isComplete(moved)" role="status">
        All numbers are equal. From now on, change your trips only here. The
        copy in the browser stays as it is.
      </p>
      <p v-else role="alert">
        The numbers differ. Go on with your trips in the browser. Save a new
        backup there, then open it here in Settings.
      </p>
      <button type="button" class="move-in__button" @click="emit('done')">
        Done
      </button>
    </template>
    <template v-else>
      <h2 id="move-in-title" class="move-in__title">
        Do you have trips in a browser?
      </h2>
      <ol class="move-in__steps">
        <li>Open Tabiki in that browser.</li>
        <li>In Settings, tap “Back up everything”.</li>
        <li>Come back and open the ZIP file here.</li>
      </ol>
      <input
        ref="picker"
        type="file"
        accept=".zip,application/zip"
        class="sr-only"
        tabindex="-1"
        aria-label="Choose the backup from the browser"
        @change="open"
      />
      <button
        type="button"
        class="move-in__button"
        :disabled="busy || !db"
        @click="picker?.click()"
      >
        {{ busy ? 'Bringing your trips…' : 'Open the backup' }}
      </button>
      <p v-if="error" role="alert">{{ error }}</p>
    </template>
  </section>
</template>

<style scoped>
.move-in {
  display: grid;
  gap: var(--space-3);
  padding: var(--space-3) 0;
  color: var(--color-ink);
  font-size: var(--text-sm);
}

.move-in__title {
  font-size: var(--text-base);
  font-weight: 600;
}

.move-in__steps {
  padding-left: var(--space-5);
  list-style: decimal;
}

.move-in__table {
  text-align: right;
}

.move-in__table tbody th {
  text-align: left;
  font-weight: 400;
}

.move-in__button {
  min-height: 44px;
  color: var(--color-ink);
  text-align: left;
  text-decoration: underline;
  text-underline-offset: 2px;
}
</style>
