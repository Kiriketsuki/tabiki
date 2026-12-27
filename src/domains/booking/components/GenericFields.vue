<script setup lang="ts">
import { PaperButton, PaperField, PaperSheet } from '@/shared/ui/paper'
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
  updated[`Title ${entries.value.length + 1}`] = ''
  emit('update:modelValue', { ...props.modelValue, custom_fields: updated })
}

function removePair(key: string): void {
  const updated = { ...props.modelValue.custom_fields }
  delete updated[key]
  emit('update:modelValue', { ...props.modelValue, custom_fields: updated })
}
</script>

<template>
  <PaperSheet>
    <div v-for="[key, value] in entries" :key="key" class="own-line">
      <PaperField
        label="Title"
        placeholder="Title"
        :model-value="key"
        @update:model-value="updatePair(key, String($event), value)"
      />
      <PaperField
        label="Text"
        placeholder="Text"
        :model-value="value"
        @update:model-value="updatePair(key, key, String($event))"
      />
      <PaperButton kind="quiet" @click="removePair(key)">
        <FieldIcon name="delete" /> Remove
      </PaperButton>
    </div>

    <PaperButton @click="addPair">
      <FieldIcon name="add" /> Add your own line
    </PaperButton>
  </PaperSheet>
</template>

<style scoped>
.own-line {
  display: grid;
  gap: var(--paper-gap);
}
</style>
