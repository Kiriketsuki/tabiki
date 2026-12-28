<script setup lang="ts">
import { ref, watchEffect } from 'vue'
import { PaperButton } from '@/shared/ui/paper'
import TestDay from '@/domains/today/components/TestDay.vue'
import { useBackup } from '@/app/composables/useBackup'
import BackupWarnings from './BackupWarnings.vue'
import DeleteAllTrips from './DeleteAllTrips.vue'

const working = defineModel<boolean>('working', { required: true })
const wiping = ref(false)
const {
  db,
  busy,
  message,
  error,
  skipped,
  skippedTrips,
  isTestDayOpen,
  endTestDay,
  backUp,
} = useBackup()

// Only start the test day question when a backup needs it.
const choosingPlan = ref(false)
function choosePlan() {
  endTestDay()
  choosingPlan.value = true
}

watchEffect(() => {
  working.value = !!busy.value || wiping.value
})
</script>

<template>
  <p class="paper-fold">
    One ZIP file holds everything, also your codes and links. Keep it private.
  </p>
  <PaperButton :disabled="!db || !!busy || wiping" @click="backUp">
    {{ busy === 'save' ? 'Saving…' : 'Back up everything' }}
  </PaperButton>
  <p v-if="!db" role="alert">Storage is unavailable. Reload Tabiki.</p>
  <p v-if="error" role="alert">{{ error }}</p>
  <p v-if="message" role="status">{{ message }}</p>
  <PaperButton v-if="isTestDayOpen" @click="choosePlan">
    End the test day
  </PaperButton>
  <TestDay v-if="choosingPlan" />
  <BackupWarnings :trips="skippedTrips" :files="skipped" />
  <div class="paper-fold">
    <DeleteAllTrips v-model:wiping="wiping" :disabled="!!busy" />
  </div>
</template>

<style scoped>
.paper-fold {
  display: grid;
  gap: var(--paper-gap);
  margin-block-start: var(--paper-gap);
  padding-block-start: var(--paper-margin);
}
</style>
