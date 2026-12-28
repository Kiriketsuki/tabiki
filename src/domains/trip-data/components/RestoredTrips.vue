<script setup lang="ts">
import { inject, onMounted, ref, shallowRef } from 'vue'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { findMissingFiles } from '@/domains/trip-data/services/file-copies'
import { logger } from '@/shared/logger'
import { forgetRestore, phoneBackupState } from '@/shared/phone-backup'
import { PaperButton, PaperMessage } from '@/shared/ui/paper'

const props = defineProps<{ tripIds: readonly string[] }>()

const db = inject(DB_KEY, null)
const isOpen = ref(false)
const missing = shallowRef<readonly string[]>([])

onMounted(async () => {
  try {
    if (!db || !(await phoneBackupState())?.wasRestored) return
    const names: string[] = []
    for (const id of props.tripIds)
      names.push(...(await findMissingFiles(db, id)))
    missing.value = names
    isOpen.value = true
  } catch (reason) {
    logger.error('[backup] the app cannot look at the restored trips', reason)
  }
})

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
    <PaperMessage v-if="missing.length" kind="alert">
      {{
        missing.length === 1
          ? '1 ticket is missing.'
          : `${missing.length} tickets are missing.`
      }}
      The backup of a phone leaves out tickets. To get them back, open your own
      backup file in Settings.
    </PaperMessage>
    <PaperMessage v-else>No ticket is missing.</PaperMessage>
    <ul v-if="missing.length" class="restored__missing">
      <li v-for="(name, index) in missing" :key="index">
        <bdi>{{ name }}</bdi>
      </li>
    </ul>
    <RouterLink v-if="missing.length" class="restored__link" to="/settings">
      Open Settings
    </RouterLink>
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

.restored__link {
  display: inline-flex;
  align-items: center;
  min-height: var(--paper-hit);
  text-decoration: underline;
}

.restored__missing {
  padding-inline-start: var(--space-5);
  list-style: disc;
}
</style>
