<script setup lang="ts">
import type { BudgetCategory } from '@/domains/budget/models/budget-types'
import { BUDGET_CATEGORY_WORDS } from '@/domains/budget/budget-words'
import CurrencyPicker from './CurrencyPicker.vue'

const props = defineProps<{
  category: BudgetCategory
  modelValue: number
  currency: string
  disabled?: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [amount: number]
  'update:currency': [currency: string]
}>()

function onAmountInput(event: Event) {
  const raw = (event.target as HTMLInputElement).value
  const parsed = parseFloat(raw)
  emit('update:modelValue', isNaN(parsed) ? 0 : parsed)
}
</script>

<template>
  <div class="allocation">
    <label :for="`budget-${props.category}`">
      {{ BUDGET_CATEGORY_WORDS[props.category] }}
    </label>
    <span class="allocation__amount">
      <input
        :id="`budget-${props.category}`"
        type="number"
        min="0"
        step="0.01"
        :value="props.modelValue"
        :disabled="props.disabled"
        @input="onAmountInput"
      />
      <CurrencyPicker
        :aria-label="`Currency of ${BUDGET_CATEGORY_WORDS[props.category]}`"
        :model-value="props.currency"
        :disabled="props.disabled"
        @update:model-value="emit('update:currency', $event)"
      />
    </span>
  </div>
</template>

<style scoped>
/* With larger text the amount stands below its word. */
.allocation {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 0 var(--paper-gap);
}

/* The amount and its currency stay together. */
.allocation__amount {
  display: flex;
  align-items: end;
  gap: var(--paper-gap);
  margin-inline-start: auto;
}

label {
  flex: 1 0 max-content;
  align-self: center;
}

input {
  inline-size: calc(var(--paper-hit) * 3);
  min-inline-size: 0;
  min-block-size: var(--paper-hit);
  border-block-end: var(--paper-line);
  font: var(--paper-text);
  text-align: end;
  appearance: textfield;
}

input::-webkit-inner-spin-button {
  appearance: none;
}
</style>
