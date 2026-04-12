<script setup lang="ts">
const props = defineProps<{ modelValue: string; disabled?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [currency: string] }>()

const CURRENCIES = [
  'USD', 'EUR', 'GBP', 'JPY', 'SGD', 'AUD', 'CAD', 'CHF',
  'CNY', 'HKD', 'NZD', 'SEK', 'NOK', 'DKK', 'INR', 'THB',
  'MYR', 'IDR', 'KRW', 'PHP',
]

function onChange(event: Event) {
  emit('update:modelValue', (event.target as HTMLSelectElement).value)
}
</script>

<template>
  <select
    :value="props.modelValue"
    :disabled="props.disabled"
    class="rounded-lg border border-slate-200 bg-white px-2 py-1 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
    @change="onChange"
  >
    <option
      v-for="currency in CURRENCIES"
      :key="currency"
      :value="currency"
      :selected="currency === props.modelValue"
    >
      {{ currency }}
    </option>
  </select>
</template>
