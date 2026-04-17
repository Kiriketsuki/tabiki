<script setup lang="ts">
import { COMMON_CURRENCY_OPTIONS } from '@/shared/currency-options'

const props = defineProps<{ modelValue: string; disabled?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [currency: string] }>()

function onChange(event: Event) {
  emit('update:modelValue', (event.target as HTMLSelectElement).value)
}
</script>

<template>
  <select
    :value="props.modelValue"
    :disabled="props.disabled"
    class="px-2 py-1 text-sm focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
    style="
      border-radius: var(--radius-paper);
      border: 1px solid var(--color-border);
      background: var(--color-surface);
      color: var(--color-ink);
      font-family: var(--font-mono);
    "
    @change="onChange"
  >
    <option
      v-for="currency in COMMON_CURRENCY_OPTIONS"
      :key="currency"
      :value="currency"
    >
      {{ currency }}
    </option>
  </select>
</template>
