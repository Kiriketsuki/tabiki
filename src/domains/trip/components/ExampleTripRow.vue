<script setup lang="ts">
import { ref, useTemplateRef } from 'vue'
import { useRouter } from 'vue-router'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { logger } from '@/shared/logger'
import { PaperButton } from '@/shared/ui/paper'
import SafeQuestion from '@/shared/ui/SafeQuestion.vue'
import { useSafeQuestion } from '@/shared/ui/use-safe-question'
import { isUntouchedExample } from '../example-trip'
import type { PersistedTrip } from '../models/persisted'

/** Says at the end of the plan that this trip is made up, and takes it away. */
const props = defineProps<{ db: ISqliteAdapter; trip: PersistedTrip }>()
const router = useRouter()
const busy = ref(false)
const error = ref('')
const start = useTemplateRef<InstanceType<typeof PaperButton>>('start')
const { asked, ask, keep, close } = useSafeQuestion<true>(
  () => start.value?.$el as HTMLElement | undefined,
)

/** One tap is enough while nobody changed it, because a tap also brings it back. */
function tapRemove(): void {
  if (isUntouchedExample(props.trip)) void remove()
  else ask(true)
}

async function remove(): Promise<void> {
  close()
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
      This trip is made up. Change what you like, and remove it when you know
      enough.
    </p>
    <SafeQuestion
      v-if="asked"
      question="Remove the example with your changes?"
      is-final
      keep-label="Keep trip"
      lose-label="Remove trip"
      @keep="keep"
      @lose="remove"
    />
    <PaperButton
      v-else
      ref="start"
      :busy="busy"
      :disabled="busy"
      @click="tapRemove"
    >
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
