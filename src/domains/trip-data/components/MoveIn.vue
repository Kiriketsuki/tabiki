<script setup lang="ts">
import { inject, ref, shallowRef } from 'vue'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { BackupError } from '@/domains/trip-data/adapters/backup-archive'
import { BackupService } from '@/domains/trip-data/services/backup-service'
import {
  hasEqualNumbers,
  isComplete,
  missingNames,
  type Moved,
} from '@/domains/trip-data/services/moved-amounts'
import { storageAdvice } from '@/shared/db/storage-full'
import { logger } from '@/shared/logger'
import { PaperButton, PaperMessage } from '@/shared/ui/paper'
import shell from '../../../../capacitor.config'

/** A person keeps the trips in the browser as long as this is only the test app. */
const isTestApp = shell.appId !== 'app.tabiki'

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
      <PaperMessage v-if="isComplete(moved)">
        All numbers are equal.
        {{
          isTestApp
            ? 'This is a test app, so go on with your trips in the browser.'
            : 'From now on, change your trips only here. The copy in the browser stays as it is.'
        }}
      </PaperMessage>
      <PaperMessage v-else-if="hasEqualNumbers(moved)" kind="alert">
        The browser could not read these, so the backup does not hold them. Go
        on with your trips in the browser.
      </PaperMessage>
      <PaperMessage v-else kind="alert">
        The numbers differ. Go on with your trips in the browser. Save a new
        backup there, then open it here in Settings.
      </PaperMessage>
      <ul v-if="missingNames(moved).length" class="move-in__missing">
        <li v-for="(name, index) in missingNames(moved)" :key="index">
          <bdi>{{ name }}</bdi>
        </li>
      </ul>
      <PaperButton @click="emit('done')">Done</PaperButton>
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
      <PaperButton :busy="busy" :disabled="!db" @click="picker?.click()">
        {{ busy ? 'Bringing your trips…' : 'Open the backup' }}
      </PaperButton>
      <PaperMessage v-if="error" kind="alert">{{ error }}</PaperMessage>
    </template>
  </section>
</template>

<style scoped>
.move-in {
  display: grid;
  justify-items: start;
  gap: var(--space-3);
  color: var(--color-ink);
}

.move-in__title {
  font-weight: 700;
}

.move-in__steps {
  padding-inline-start: var(--space-5);
  list-style: decimal;
}

.move-in__missing {
  padding-inline-start: var(--space-5);
  list-style: disc;
}

.move-in__table :is(th, td) {
  padding: var(--space-1) var(--space-3);
  text-align: end;
}

.move-in__table tbody th {
  padding-inline-start: 0;
  text-align: start;
  font-weight: 400;
}
</style>
