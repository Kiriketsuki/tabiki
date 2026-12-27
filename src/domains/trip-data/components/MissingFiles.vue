<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ names: readonly string[] }>()
const emit = defineEmits<{ close: [] }>()

const title = computed(() =>
  props.names.length === 1
    ? '1 file is not on this device.'
    : `${props.names.length} files are not on this device.`,
)
</script>

<template>
  <div
    role="alert"
    class="mt-4 rounded-[var(--radius-paper)] border border-accent-danger bg-surface p-4 text-sm text-ink"
    style="overflow-wrap: anywhere"
  >
    <p class="font-semibold">Your trip is here. {{ title }}</p>
    <ul class="mt-2 list-disc pl-5">
      <li v-for="(name, index) in names" :key="index">{{ name }}</li>
    </ul>
    <p class="mt-2">
      A trip file holds only the names of tickets and photos. Keep the original
      files, or restore a backup from the other device.
    </p>
    <button
      type="button"
      class="mt-3 min-h-11 rounded-lg border border-edge px-4 text-ink"
      @click="emit('close')"
    >
      Open the trip
    </button>
  </div>
</template>
