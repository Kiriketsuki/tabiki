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
    <label class="w-36 shrink-0 text-sm font-medium text-slate-700">
      {{ CATEGORY_LABELS[props.category] }}
    </label>
    <input
      type="number"
      min="0"
      step="0.01"
      :value="props.modelValue"
      :disabled="props.disabled"
      class="w-32 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
      @input="onAmountInput"
    />
    <CurrencyPicker
      :model-value="props.currency"
      :disabled="props.disabled"
      @update:model-value="emit('update:currency', $event)"
    />
  </div>
</template>
