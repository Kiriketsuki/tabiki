<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { useTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'
defineProps<{ tripId: string }>()
const emit = defineEmits<{ 'setup-clicked': [] }>()
const readOnly = useTripReadOnly()
</script>

<template>
  <div
    class="flex flex-col items-center justify-center p-12 text-center"
    style="
      border-radius: var(--radius-card);
      border: 1px solid var(--color-border);
      background: var(--color-surface);
      box-shadow: var(--shadow-sm);
    "
  >
    <span class="text-5xl" aria-hidden="true"><FieldIcon name="budget" /></span>
    <h2
      class="mt-4 text-xl"
      style="font-family: var(--font-display); color: var(--color-ink)"
    >
      {{ readOnly ? 'This trip has no budget' : 'No budget set up yet' }}
    </h2>
    <p
      v-if="!readOnly"
      class="mt-2 max-w-xs text-sm"
      style="color: var(--color-ink-dim)"
    >
      Track your spending by setting up a budget for this trip.
    </p>
    <button
      v-if="!readOnly"
      type="button"
      class="mt-6 px-5 py-2.5 text-sm font-medium"
      style="
        border-radius: var(--radius-stamp);
        background: var(--color-accent-primary);
        color: var(--color-surface);
      "
      @click="emit('setup-clicked')"
    >
      Set up budget
    </button>
  </div>
</template>
