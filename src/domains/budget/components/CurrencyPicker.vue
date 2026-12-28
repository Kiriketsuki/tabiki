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

<style scoped>
select {
  min-block-size: var(--paper-hit);
  border-block-end: var(--paper-line);
  font: var(--paper-text);
}
</style>
