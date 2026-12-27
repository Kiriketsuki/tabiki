<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { computed } from 'vue'
import type { GenericDetails } from '@/domains/booking/models/booking-types'

const props = defineProps<{
  modelValue: GenericDetails
}>()

const emit = defineEmits<{
  'update:modelValue': [value: GenericDetails]
}>()

const entries = computed(() => Object.entries(props.modelValue.custom_fields))

function updatePair(previousKey: string, nextKey: string, value: string): void {
  const updated = { ...props.modelValue.custom_fields }
  delete updated[previousKey]
  if (nextKey.trim()) {
    updated[nextKey] = value
  }
  emit('update:modelValue', { ...props.modelValue, custom_fields: updated })
}

function addPair(): void {
  const updated = { ...props.modelValue.custom_fields }
  updated[`Field ${entries.value.length + 1}`] = ''
  emit('update:modelValue', { ...props.modelValue, custom_fields: updated })
}

function removePair(key: string): void {
  const updated = { ...props.modelValue.custom_fields }
  delete updated[key]
  emit('update:modelValue', { ...props.modelValue, custom_fields: updated })
}
</script>

<template>
  <div class="space-y-3">
    <div
      v-for="[key, value] in entries"
      :key="key"
      class="grid gap-2 md:grid-cols-[1fr_1fr_auto]"
    >
      <input
        class="rounded-xl border border-edge px-3 py-2 text-sm"
        :value="key"
        placeholder="Field"
        @input="
          updatePair(key, ($event.target as HTMLInputElement).value, value)
        "
      />
      <input
        class="rounded-xl border border-edge px-3 py-2 text-sm"
        :value="value"
        placeholder="Value"
        @input="updatePair(key, key, ($event.target as HTMLInputElement).value)"
      />
      <button
        type="button"
        class="rounded-xl border border-edge px-3 py-2 text-sm text-ink-dim"
        @click="removePair(key)"
      >
        <FieldIcon name="delete" /> Remove
      </button>
    </div>

    <button
      type="button"
      class="rounded-xl border border-dashed border-edge px-4 py-2 text-sm text-ink"
      @click="addPair"
    >
      <FieldIcon name="add" /> Add Custom Field
    </button>
  </div>
</template>
