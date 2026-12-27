<script setup lang="ts">
import type { BudgetCategory } from '@/domains/budget/models/budget-types'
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

const CATEGORY_LABELS: Record<BudgetCategory, string> = {
  flights: 'Flights',
  hotels: 'Hotels',
  food: 'Food & Dining',
  activities: 'Activities',
  misc: 'Miscellaneous',
}

function onAmountInput(event: Event) {
  const raw = (event.target as HTMLInputElement).value
  const parsed = parseFloat(raw)
  emit('update:modelValue', isNaN(parsed) ? 0 : parsed)
}
</script>

<template>
  <div class="flex items-center gap-3">
    <label
      class="w-24 shrink-0 sm:w-36 text-sm font-medium"
      style="color: var(--color-ink); font-family: var(--font-body)"
    >
      {{ CATEGORY_LABELS[props.category] }}
    </label>
    <input
      type="number"
      min="0"
      step="0.01"
      :value="props.modelValue"
      :disabled="props.disabled"
      class="w-32 min-w-0 flex-1 px-3 sm:flex-none py-1.5 text-sm focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
      style="
        border-radius: var(--radius-paper);
        border: 1px solid var(--color-border);
        background: var(--color-surface);
        color: var(--color-ink);
        font-family: var(--font-mono);
      "
      @input="onAmountInput"
    />
    <CurrencyPicker
      :model-value="props.currency"
      :disabled="props.disabled"
      @update:model-value="emit('update:currency', $event)"
    />
  </div>
</template>
