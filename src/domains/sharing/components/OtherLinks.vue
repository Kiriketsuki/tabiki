<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { SavedLink } from '@/domains/sharing/models/planned-share'
import type { PublishResult } from '@/domains/sharing/services/publish-service'
import type { Sharing } from '@/domains/sharing/sharing'

const props = defineProps<{
  others: readonly { readonly tripName: string; readonly link: SavedLink }[]
  sharing: Sharing | null
}>()

const isBusy = ref(false)
const results = ref<readonly PublishResult[]>()
const hasFailed = ref(false)
watch(
  () => props.others,
  () => {
    results.value = undefined
    hasFailed.value = false
  },
)

const answer = computed(() => {
  if (hasFailed.value) return 'Tabiki could not stop the links. Try again.'
  const open = results.value?.find(({ kind }) => kind !== 'stopped')
  switch (open?.kind) {
    case undefined:
      return results.value && 'Nobody can open the links of the backup now.'
    case 'sign-in-needed':
    case 'not-a-planner':
      return 'Not stopped yet. Open a trip, tap "Share with your group" and sign in. Then Tabiki stops the links by itself.'
    case 'other-planner':
      return `Not stopped yet. Sign in as ${open.email}. Then Tabiki stops the links by itself.`
    default:
      return 'Not stopped yet. Tabiki tries again by itself when the phone has a signal.'
  }
})

async function stopAll(): Promise<void> {
  const { sharing, others } = props
  const isSure = confirm(
    'Stop these links of the backup? Your group can then never open them again. The links on this device stay.',
  )
  if (!sharing || isBusy.value || !isSure) return
  isBusy.value = true
  hasFailed.value = false
  try {
    const ends: PublishResult[] = []
    for (const { link } of others) {
      ends.push(await sharing.publisher.endOtherLink(link))
    }
    results.value = ends
  } catch (error) {
    console.error('Tabiki could not stop a link of a backup', error)
    hasFailed.value = true
  } finally {
    isBusy.value = false
  }
}
</script>

<template>
  <div class="other-links" role="alert">
    These trips already have a link on this device, and Tabiki kept it. The
    backup holds another link for each one. Your group can possibly still open
    that link.
    <ul>
      <li v-for="({ tripName }, index) in others" :key="index">
        {{ tripName }}
      </li>
    </ul>
    <button
      v-if="sharing && (!results || hasFailed)"
      type="button"
      :disabled="isBusy"
      @click="stopAll"
    >
      {{ isBusy ? 'Stopping…' : 'Stop the links of the backup' }}
    </button>
    <p v-if="answer">{{ answer }}</p>
  </div>
</template>

<style scoped>
.other-links button {
  min-height: 48px;
  margin-top: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-edge);
  border-radius: var(--radius-stamp);
  background: var(--color-surface);
  color: var(--color-ink);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.other-links button:disabled {
  opacity: 0.6;
  cursor: wait;
}
</style>
