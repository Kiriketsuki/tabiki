<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import type { ShareSwitches } from '@/domains/sharing/services/shared-copy'

const props = defineProps<{ switches: ShareSwitches; disabled: boolean }>()
const emit = defineEmits<{ change: [switches: ShareSwitches] }>()

type Switch = Exclude<keyof ShareSwitches, 'plannerName'>
const OPTIONS: readonly {
  readonly key: Switch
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

function toggle(key: Switch): void {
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
          <small :id="`share-${key}-hint`">{{ hint }}</small>
        </span>
        <span class="share-switches__state" aria-hidden="true">
          <FieldIcon v-if="switches[key]" name="check" />
          {{ switches[key] ? 'Shared' : 'Not shared' }}
        </span>
      </button>
    </li>
  </ul>
</template>

<style scoped>
.share-switches li {
  border-block-end: var(--paper-line);
}

.share-switches button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--paper-margin);
  inline-size: 100%;
  min-block-size: var(--paper-row);
  padding-block: var(--paper-gap);
  background: none;
  text-align: start;
  cursor: pointer;
}

.share-switches button:disabled {
  cursor: wait;
}

.share-switches__text > * {
  display: block;
}

.share-switches__state {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--paper-unit);
  min-inline-size: calc(2 * var(--paper-hit));
  min-block-size: calc(2 * var(--paper-margin));
  padding-inline: var(--paper-unit);
  border: var(--paper-line);
  border-color: var(--paper-quiet);
  font: var(--paper-small);
  font-weight: 700;
}

.share-switches__state svg {
  inline-size: var(--paper-margin);
  block-size: var(--paper-margin);
}

[aria-checked='true'] .share-switches__state {
  background: var(--paper-ink);
  color: var(--paper-bg);
}
</style>
