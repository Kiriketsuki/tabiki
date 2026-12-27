<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { computed } from 'vue'
import type { BudgetSummary } from '@/domains/budget/models/persisted'
import { formatMoney } from '@/domains/budget/format-money'

const props = defineProps<{ summary: BudgetSummary }>()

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
    v-if="summary.skippedBookings.length > 0"
    class="flex gap-2 px-4 py-3 text-sm"
    style="
      border-radius: var(--radius-paper);
      border: 1px solid var(--color-accent-info);
      background: var(--color-surface);
      color: var(--color-ink);
    "
    data-testid="skipped-bookings"
  >
    <span aria-hidden="true"><FieldIcon name="warning" /></span>
    <div>
      <p>
        {{
          summary.skippedBookings.length === 1
            ? '1 booking does not count, because Tabiki has no exchange rate for it:'
            : `${summary.skippedBookings.length} bookings do not count, because Tabiki has no exchange rate for them:`
        }}
      </p>
      <ul class="my-1 list-disc pl-5">
        <li v-for="booking in summary.skippedBookings" :key="booking.id">
          {{ booking.name }},
          {{ formatMoney(booking.amount, booking.currency) }}
        </li>
      </ul>
      <p>
        Tabiki looks for new rates when you open the budget with a signal. If
        this message stays, check the currency of the booking.
      </p>
    </div>
  </div>

  <p
    v-if="age"
    class="flex gap-2 px-1 text-sm"
    :style="{
      color: summary.hasStaleRates
        ? 'var(--color-accent-danger)'
        : 'var(--color-ink-dim)',
    }"
    data-testid="rate-age"
  >
    <span v-if="summary.hasStaleRates" aria-hidden="true"
      ><FieldIcon name="warning"
    /></span>
    <span>
      Bookings in other currencies use exchange rates that Tabiki got
      {{ age }}.
      <template v-if="summary.hasStaleRates">
        These rates are old, so the sums can be wrong.
      </template>
    </span>
  </p>
</template>
