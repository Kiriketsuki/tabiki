<script setup lang="ts">
import { ref } from 'vue'

const props = defineProps<{ link: string }>()
const field = ref<HTMLInputElement>()
const message = ref('')

async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(props.link)
    message.value = 'You copied the link.'
  } catch {
    // Some browsers refuse the clipboard. The person can still copy by hand.
    field.value?.select()
    message.value = 'Copy the marked link.'
  }
}
</script>

<template>
  <div class="share-link">
    <p>
      Send this link only to your group. Each person who has it can read the
      trip.
    </p>
    <div class="share-link__row">
      <input
        ref="field"
        readonly
        :value="link"
        aria-label="Link to the trip"
        @focus="field?.select()"
      />
      <button type="button" @click="copy">Copy link</button>
    </div>
    <p role="status" class="share-link__message">{{ message }}</p>
  </div>
</template>

<style scoped>
.share-link__row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-3);
}

.share-link__row input {
  flex: 1 1 14rem;
  min-width: 0;
  min-height: var(--tap-target);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-ink-dim);
  border-radius: var(--radius-paper);
  background: var(--color-card);
  color: var(--color-ink);
  font: var(--text-sm) var(--font-mono);
}

.share-link__row button {
  min-height: var(--tap-target);
  padding: var(--space-2) var(--space-4);
  border: 1px solid var(--color-ink);
  border-radius: var(--radius-stamp);
  background: var(--color-surface);
  color: var(--color-ink);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.share-link__message {
  min-height: 1.6em;
  margin-top: var(--space-2);
  font-size: var(--text-sm);
}
</style>
