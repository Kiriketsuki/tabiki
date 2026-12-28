<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { computed } from 'vue'
import type { BudgetSummary } from '@/domains/budget/models/persisted'
import { formatMoney } from '@/domains/budget/format-money'

/** The missing bookings are a warning. The age of the rates ends the page. */
const props = defineProps<{
  summary: BudgetSummary
  part?: 'skipped' | 'age'
}>()

const DAY_MS = 24 * 60 * 60 * 1000
const startOfDay = (moment: Date): number =>
  new Date(moment).setHours(0, 0, 0, 0)

/** For example "today", "yesterday" or "12 days ago". */
const age = computed(() => {
  if (!props.summary.ratesFetchedAt) return null
  const saved = new Date(props.summary.ratesFetchedAt)
  const days = Math.round((startOfDay(new Date()) - startOfDay(saved)) / DAY_MS)
  return new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(
    -Math.max(0, days),
    'day',
  )
})
</script>

<template>
  <div
    v-if="part !== 'age' && summary.skippedBookings.length > 0"
    class="rate-note"
    data-testid="skipped-bookings"
  >
    <p>
      <FieldIcon name="warning" />
      {{
        summary.skippedBookings.length === 1
          ? '1 booking does not count, because Tabiki has no exchange rate for it:'
          : `${summary.skippedBookings.length} bookings do not count, because Tabiki has no exchange rate for them:`
      }}
    </p>
    <ul>
      <li v-for="booking in summary.skippedBookings" :key="booking.id">
        {{ booking.name }},
        {{ formatMoney(booking.amount, booking.currency) }}
      </li>
    </ul>
    <p>
      Tabiki looks for new rates when you open the budget with a signal. If this
      message stays, check the currency of the booking.
    </p>
  </div>

  <p
    v-if="part !== 'skipped' && age"
    class="rate-age"
    :class="{ 'rate-age--old': summary.hasStaleRates }"
    data-testid="rate-age"
  >
    <FieldIcon v-if="summary.hasStaleRates" name="warning" />
    Bookings in other currencies use exchange rates that Tabiki got
    {{ age }}.
    <template v-if="summary.hasStaleRates">
      These rates are old, so the sums can be wrong.
    </template>
  </p>
</template>

<style scoped>
.rate-note {
  display: grid;
  gap: var(--paper-unit);
  border-block: var(--paper-fold);
  padding-block: var(--paper-gap);
}

ul {
  list-style: disc;
  padding-inline-start: var(--paper-section);
}

.rate-age {
  font: var(--paper-small);
  color: var(--paper-quiet);
}

.rate-age--old {
  color: var(--paper-pen);
}
</style>
