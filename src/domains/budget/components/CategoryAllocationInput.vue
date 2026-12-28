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
  </div>
</template>

<style scoped>
.allocation {
  display: flex;
  align-items: end;
  gap: var(--paper-gap);
}

label {
  flex: 1;
  min-inline-size: 0;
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
