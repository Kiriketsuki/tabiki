<script setup lang="ts">
import { inject, onMounted, ref, shallowRef } from 'vue'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { BackupError } from '@/domains/trip-data/adapters/backup-archive'
import { BackupService } from '@/domains/trip-data/services/backup-service'
import { findMissingFiles } from '@/domains/trip-data/services/file-copies'
import { storageAdvice } from '@/shared/db/storage-full'
import { logger } from '@/shared/logger'
import { forgetRestore, phoneBackupState } from '@/shared/phone-backup'
import { PaperButton, PaperMessage } from '@/shared/ui/paper'

const props = defineProps<{ tripIds: readonly string[] }>()

const db = inject(DB_KEY, null)
const picker = ref<HTMLInputElement>()
const isOpen = ref(false)
const busy = ref(false)
const error = ref('')
const missing = shallowRef<readonly string[]>([])

async function readMissing(): Promise<void> {
  if (!db) return
  const names: string[] = []
  for (const id of props.tripIds)
    names.push(...(await findMissingFiles(db, id)))
  missing.value = names
}

onMounted(async () => {
  try {
    if (!db || !(await phoneBackupState()).wasRestored) return
    await readMissing()
    isOpen.value = true
  } catch (reason) {
    logger.error('[backup] the app cannot look at the restored trips', reason)
  }
})

/** Takes only tickets, because the trips here can be newer than the backup file. */
async function bringTickets(): Promise<void> {
  const file = picker.value?.files?.[0]
  if (!db || !file || busy.value) return
  busy.value = true
  error.value = ''
  try {
    const archive = new Uint8Array(await file.arrayBuffer())
    const count = await new BackupService(db).bringMissingFiles(archive)
    if (!count) error.value = 'This backup file holds none of these tickets.'
  } catch (reason) {
    logger.error('[backup] the tickets did not come back', reason)
    error.value =
      storageAdvice(reason) ??
      (reason instanceof BackupError
        ? reason.message
        : 'Tabiki could not open this backup file. Check the ZIP file, then try again.')
  } finally {
    if (picker.value) picker.value.value = ''
    try {
      // A full phone can stop after the first tickets, and the list must show it.
      await readMissing()
    } catch (reason) {
      logger.error('[backup] the list of missing tickets is old', reason)
    }
    busy.value = false
  }
}

async function close(): Promise<void> {
  isOpen.value = false
  try {
    await forgetRestore()
  } catch (reason) {
    logger.error('[backup] these words come again at the next start', reason)
  }
}
</script>

<template>
  <section v-if="isOpen" class="restored" aria-labelledby="restored-title">
    <h2 id="restored-title" class="restored__title">Your trips are back</h2>
    <template v-if="missing.length">
      <PaperMessage kind="alert">
        {{
          missing.length === 1
            ? '1 ticket is missing.'
            : `${missing.length} tickets are missing.`
        }}
        The backup of a phone leaves out tickets. If you have a backup file of
        Tabiki, open it here. Your trips stay as they are.
      </PaperMessage>
      <ul class="restored__missing">
        <li v-for="(name, index) in missing" :key="index">
          <bdi>{{ name }}</bdi>
        </li>
      </ul>
      <input
        ref="picker"
        type="file"
        accept=".zip,application/zip"
        class="sr-only"
        tabindex="-1"
        aria-label="Choose the backup file with the tickets"
        @change="bringTickets"
      />
      <PaperButton :busy="busy" @click="picker?.click()">
        {{ busy ? 'Bringing your tickets…' : 'Open a backup file' }}
      </PaperButton>
    </template>
    <PaperMessage v-else>No ticket is missing.</PaperMessage>
    <PaperMessage v-if="error" kind="alert">{{ error }}</PaperMessage>
    <PaperButton @click="close">Done</PaperButton>
  </section>
</template>

<style scoped>
.restored {
  display: grid;
  justify-items: start;
  gap: var(--space-3);
  color: var(--color-ink);
}

.restored__title {
  font-weight: 700;
}

.restored__missing {
  padding-inline-start: var(--space-5);
  list-style: disc;
}
</style>
