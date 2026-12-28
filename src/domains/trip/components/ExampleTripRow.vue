<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { logger } from '@/shared/logger'
import { PaperButton } from '@/shared/ui/paper'

/** Says at the end of the plan that this trip is made up, and takes it away. */
const props = defineProps<{ db: ISqliteAdapter }>()
const router = useRouter()
const busy = ref(false)
const error = ref('')

async function remove(): Promise<void> {
  busy.value = true
  error.value = ''
  try {
    const { removeExample } = await import('../services/open-example')
    await removeExample(props.db)
    await router.push('/')
  } catch (reason) {
    logger.error('[example] the trip stayed', reason)
    error.value = 'Tabiki could not remove this trip. Try again.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="example-row" aria-label="Example">
    <p>
      This trip is made up, and a backup leaves it out. Change what you like,
      and remove it when you know enough.
    </p>
    <PaperButton :busy="busy" :disabled="busy" @click="remove">
      Remove the example
    </PaperButton>
    <p v-if="error" role="alert">{{ error }}</p>
  </section>
</template>

<style scoped>
.example-row {
  display: grid;
  gap: var(--paper-gap);
  padding: var(--paper-gap) var(--paper-margin);
}

.example-row [role='alert'] {
  color: var(--paper-pen);
}
</style>
