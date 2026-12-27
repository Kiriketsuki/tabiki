<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import {
  OPEN_MESSAGES,
  secretFromPaste,
} from '@/domains/sharing/services/open-messages'
import { SHARING_KEY, sharingFor } from '@/domains/sharing/sharing'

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
  <main class="open-link">
    <h1 v-if="message">{{ message.title }}</h1>
    <h1 v-else-if="asksForLink">Open a shared trip</h1>
    <h1 v-else>Someone in your group shared a trip with you.</h1>

    <p v-if="message" role="alert">{{ message.nextStep }}</p>
    <p v-else-if="asksForLink">Paste the link that you got in the chat.</p>

    <form v-if="asksForLink" @submit.prevent="openPasted">
      <input
        v-model="pasted"
        type="text"
        inputmode="url"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        aria-label="Link to the trip"
        required
      />
      <button type="submit" :disabled="isOpening">
        {{ isOpening ? 'Opening…' : 'Open trip' }}
      </button>
    </form>
    <button
      v-else-if="!message || message.action === 'try-again'"
      type="button"
      :disabled="isOpening"
      @click="open(secret)"
    >
      {{ isOpening ? 'Opening…' : message ? 'Try again' : 'Open trip' }}
    </button>
  </main>
</template>

<style scoped>
.open-link {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-5);
  min-height: 100dvh;
  padding: calc(var(--space-6) + env(safe-area-inset-top)) var(--space-6)
    calc(var(--space-6) + env(safe-area-inset-bottom));
  text-align: center;
  color: var(--color-ink);
}

h1 {
  max-width: 22rem;
  font-size: var(--text-3xl);
  text-wrap: balance;
}

p {
  max-width: 22rem;
  font-size: var(--text-lg);
}

form {
  display: grid;
  gap: var(--space-3);
  width: min(100%, 22rem);
}

input {
  min-height: 48px;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-ink);
  border-radius: var(--radius-paper);
  background: var(--color-card);
  color: var(--color-ink);
  font: var(--text-base) var(--font-mono);
}

button {
  min-width: 12rem;
  min-height: 48px;
  padding: var(--space-3) var(--space-6);
  border: 1px solid var(--color-ink);
  border-radius: var(--radius-stamp);
  background: var(--color-ink);
  color: var(--color-surface);
  font: 600 var(--text-lg) var(--font-body);
  cursor: pointer;
}

button:disabled {
  opacity: 0.6;
  cursor: wait;
}
</style>
