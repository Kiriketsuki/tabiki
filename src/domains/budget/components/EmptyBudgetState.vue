<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton } from '@/shared/ui/paper'
import { useTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'
defineProps<{ tripId: string }>()
const emit = defineEmits<{ 'setup-clicked': [] }>()
const readOnly = useTripReadOnly()
</script>

<template>
  <div class="budget-empty">
    <FieldIcon name="budget" />
    <h2>
      {{ readOnly ? 'This trip has no budget' : 'No budget set up yet' }}
    </h2>
    <p v-if="!readOnly">
      Track your spending by setting up a budget for this trip.
    </p>
    <PaperButton v-if="!readOnly" kind="primary" @click="emit('setup-clicked')">
      Set up budget
    </PaperButton>
  </div>
</template>

<style scoped>
.budget-empty {
  display: grid;
  justify-items: center;
  gap: var(--paper-gap);
  padding-block: var(--paper-section);
  text-align: center;
}

h2 {
  font: var(--paper-text);
  font-weight: 700;
}
</style>
