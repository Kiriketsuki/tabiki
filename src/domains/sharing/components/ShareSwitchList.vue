<script setup lang="ts">
import type { ShareSwitches } from '@/domains/sharing/services/shared-copy'

const props = defineProps<{ switches: ShareSwitches; disabled: boolean }>()
const emit = defineEmits<{ change: [switches: ShareSwitches] }>()

const OPTIONS: readonly {
  readonly key: keyof ShareSwitches
  readonly label: string
  readonly hint: string
}[] = [
  {
    key: 'bookingCodes',
    label: 'Booking codes',
    hint: 'Also seats, booking notes and special instructions. A code and a last name are often enough to change a flight.',
  },
  {
    key: 'costs',
    label: 'Costs',
    hint: 'The price of each stop and booking, and the budget.',
  },
  {
    key: 'notes',
    label: 'Notes',
    hint: 'The notes of the trip, of each day and of each stop.',
  },
]

function toggle(key: keyof ShareSwitches): void {
  emit('change', { ...props.switches, [key]: !props.switches[key] })
}
</script>

<template>
  <ul class="share-switches">
    <li v-for="{ key, label, hint } in OPTIONS" :key="key">
      <button
        type="button"
        role="switch"
        :aria-checked="switches[key]"
        :aria-labelledby="`share-${key}`"
        :aria-describedby="`share-${key}-hint`"
        :disabled="disabled"
        @click="toggle(key)"
      >
        <span class="share-switches__text">
          <strong :id="`share-${key}`">{{ label }}</strong>
          <span :id="`share-${key}-hint`">{{ hint }}</span>
        </span>
        <span class="share-switches__state" aria-hidden="true">
          {{ switches[key] ? 'Shared' : 'Not shared' }}
        </span>
      </button>
    </li>
  </ul>
</template>

<style scoped>
.share-switches {
  list-style: none;
  margin: 0;
  padding: 0;
  border-top: 1px dashed var(--color-rule);
}

.share-switches li {
  border-bottom: 1px dashed var(--color-rule);
}

.share-switches button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  width: 100%;
  min-height: var(--tap-target);
  padding: var(--space-3) 0;
  text-align: left;
  color: var(--color-ink);
  font: inherit;
  cursor: pointer;
}

.share-switches button:disabled {
  cursor: wait;
}

.share-switches__text strong {
  display: block;
  font-weight: 600;
}

.share-switches__text span {
  display: block;
  font-size: var(--text-sm);
  line-height: 1.4;
}

.share-switches__state {
  flex: none;
  min-width: 6.5rem;
  padding: var(--space-1) var(--space-2);
  border: 1px dashed var(--color-ink);
  border-radius: var(--radius-stamp);
  text-align: center;
  font-size: var(--text-sm);
  font-weight: 600;
}

[aria-checked='true'] .share-switches__state {
  border-style: solid;
  background: var(--color-ink);
  color: var(--color-surface);
}
</style>
