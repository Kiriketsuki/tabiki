<script setup lang="ts">
import { inject, nextTick, ref, useTemplateRef } from 'vue'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { storageAdvice } from '@/shared/db/storage-full'
import { removeFollowedTrip } from '@/domains/sharing/keep-following'
import { SHARING_KEY, sharingFor } from '@/domains/sharing/sharing'

const props = defineProps<{ db: ISqliteAdapter; tripId: string }>()
const emit = defineEmits<{ removed: [] }>()

const sharing = inject(SHARING_KEY, null) ?? sharingFor(props.db)
const isAsking = ref(false)
const isRemoving = ref(false)
const problem = ref('')
const start = useTemplateRef<HTMLButtonElement>('start')
const keep = useTemplateRef<HTMLButtonElement>('keep')

/** The focus follows the question, for a keyboard and a screen reader. */
async function ask(isOpen: boolean): Promise<void> {
  isAsking.value = isOpen
  problem.value = ''
  await nextTick()
  ;(isOpen ? keep : start).value?.focus()
}

async function remove(): Promise<void> {
  if (!sharing || isRemoving.value) return
  isRemoving.value = true
  problem.value = ''
  try {
    await removeFollowedTrip(sharing.opener, props.tripId)
    emit('removed')
  } catch (error) {
    console.error('The shared trip was not removed', error)
    problem.value =
      storageAdvice(error) ?? 'Tabiki could not remove this trip. Try again.'
  } finally {
    isRemoving.value = false
  }
}
</script>

<template>
  <section v-if="sharing" class="remove-followed" aria-label="Remove this trip">
    <template v-if="isAsking">
      <p id="remove-followed-question">
        Remove this trip and its saved map from this phone? The link still
        works. You get the trip back when you open it again.
      </p>
      <button
        ref="keep"
        type="button"
        aria-describedby="remove-followed-question"
        :disabled="isRemoving"
        @click="ask(false)"
      >
        Keep trip
      </button>
      <button type="button" :disabled="isRemoving" @click="remove">
        {{ isRemoving ? 'Removing…' : 'Remove trip' }}
      </button>
    </template>
    <button v-else ref="start" type="button" @click="ask(true)">
      Remove this trip from my phone
    </button>
    <p v-if="problem" role="alert">{{ problem }}</p>
  </section>
</template>

<style scoped>
.remove-followed {
  padding: var(--space-3);
  color: var(--color-ink);
}

.remove-followed button {
  min-height: var(--tap-target);
  margin-right: var(--space-4);
  padding: var(--space-2) 0;
  color: var(--color-ink);
  font: inherit;
  text-decoration: underline;
  text-underline-offset: 0.2em;
  cursor: pointer;
}
</style>
