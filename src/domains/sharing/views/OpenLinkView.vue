<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import {
  OPEN_MESSAGES,
  secretFromPaste,
} from '@/domains/sharing/services/open-messages'
import { SHARING_KEY, sharingFor } from '@/domains/sharing/sharing'
import {
  PaperButton,
  PaperField,
  PaperPage,
  PaperSheet,
  PaperTitle,
} from '@/shared/ui/paper'

// The page loads nothing by itself. A chat app that makes a preview runs this page
// too, and it must not get the trip.

const route = useRoute()
const router = useRouter()
const db = inject(DB_KEY, null)
const sharing = inject(SHARING_KEY, null) ?? (db ? sharingFor(db) : null)

const secret = computed(() => route.hash.slice(1))
const pasted = ref('')
const isOpening = ref(false)
const problem = ref<keyof typeof OPEN_MESSAGES | null>(
  !db ? 'no-storage' : !sharing ? 'no-server' : null,
)
const message = computed(() =>
  problem.value ? OPEN_MESSAGES[problem.value] : null,
)
const title = computed(() => {
  if (message.value) return message.value.title
  return asksForLink.value
    ? 'Open a shared trip'
    : 'Someone in your group shared a trip with you.'
})
const asksForLink = computed(() =>
  message.value ? message.value.action === 'paste' : secret.value === '',
)

// A second link in the same tab changes only the part after the #.
watch(secret, () => {
  if (!isOpening.value) problem.value = null
})

async function open(linkSecret: string): Promise<void> {
  if (!sharing || isOpening.value) return
  isOpening.value = true
  problem.value = null
  try {
    const result = await sharing.opener.open(linkSecret)
    if (result.kind === 'problem') {
      problem.value = result.problem
      return
    }
    // This also takes the secret out of the address and out of the history.
    await router.replace({
      name: 'trip-detail',
      params: { slug: result.tripId },
    })
  } catch (error) {
    console.error('The link did not open', error)
    problem.value = 'failed'
  } finally {
    isOpening.value = false
  }
}

const openPasted = () => open(secretFromPaste(pasted.value))
</script>

<template>
  <PaperPage class="open-link">
    <PaperSheet>
      <PaperTitle :title="title" />

      <p v-if="message" role="alert">{{ message.nextStep }}</p>
      <p v-else-if="asksForLink">Paste the link that you got in the chat.</p>

      <form v-if="asksForLink" @submit.prevent="openPasted">
        <PaperField
          v-model="pasted"
          label="Link to the trip"
          type="text"
          inputmode="url"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          required
        />
        <PaperButton type="submit" kind="primary" :busy="isOpening">
          {{ isOpening ? 'Opening…' : 'Open trip' }}
        </PaperButton>
      </form>
      <PaperButton
        v-else-if="!message || message.action === 'try-again'"
        kind="primary"
        :busy="isOpening"
        @click="open(secret)"
      >
        {{ isOpening ? 'Opening…' : message ? 'Try again' : 'Open trip' }}
      </PaperButton>
    </PaperSheet>
  </PaperPage>
</template>

<style scoped>
/* The title and the action stay together in the middle, where the thumb reaches. */
.open-link :deep(main) {
  display: grid;
}

.open-link .paper-sheet {
  inline-size: 100%;
  max-inline-size: calc(12 * var(--paper-hit));
  gap: var(--paper-section);
  margin-block: auto;
  padding-block-end: calc(var(--paper-section) + var(--safe-bottom));
}

/* The next step belongs to the title. */
.paper-title + p {
  margin-block-start: calc(-1 * var(--paper-margin));
}

form {
  display: grid;
  gap: var(--paper-section);
}
</style>
