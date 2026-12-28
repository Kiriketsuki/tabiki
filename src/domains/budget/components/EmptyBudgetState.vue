<script setup lang="ts">
import { PaperButton } from '@/shared/ui/paper'
import { computed } from 'vue'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import { totalWords } from '@/domains/booking/services/cost-words'
import { useTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'
defineProps<{ tripId: string }>()
const emit = defineEmits<{ 'setup-clicked': [] }>()
const readOnly = useTripReadOnly()
const context = useTripContextStore()

/** What the bookings cost, as the list of bookings says it. */
const bookingCost = computed(() => {
  const home = context.trip?.home_currency ?? ''
  const costs = context.bookings.map((booking) => ({
    amount: booking.cost_amount ?? 0,
    currency: booking.cost_currency ?? home,
  }))
  return costs.some(({ amount }) => amount) ? totalWords(costs, home) : ''
})
</script>

<template>
  <div class="budget-empty">
    <!-- A viewer cannot set a budget, so the page says that there is none. -->
    <h2 v-if="readOnly">This trip has no budget</h2>
    <p v-if="bookingCost">
      Your bookings cost
      <strong class="budget-empty__sum">{{ bookingCost }}</strong>
    </p>
    <h2 v-else-if="!readOnly">No budget set up yet</h2>
    <template v-if="!readOnly">
      <p>Set a budget to see what is left.</p>
      <PaperButton kind="primary" @click="emit('setup-clicked')">
        Set up budget
      </PaperButton>
    </template>
  </div>
</template>

<style scoped>
.budget-empty {
  display: grid;
  justify-items: start;
  gap: var(--paper-gap);
  padding-block: var(--paper-gap);
}

.budget-empty__sum {
  display: block;
  font: var(--paper-title);
}

h2 {
  font: var(--paper-text);
  font-weight: 700;
}
</style>
