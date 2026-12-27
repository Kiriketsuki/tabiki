<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { toCurrencyCode } from '@/shared/currency-options'
import type { BookingStatus } from '@/domains/booking/models/booking-types'
import {
  bookingStatusText,
  countText,
} from '@/domains/booking/services/booking-words'
import { computed } from 'vue'
import { useTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'

export interface SheetBookingRow {
  id: string
  type: string
  title: string
  meta?: string
  amount: number
  currency: string
  status: BookingStatus
  dateLabel?: string
}

interface Props {
  bookings: ReadonlyArray<SheetBookingRow>
  currency?: string
  showCosts?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  currency: 'USD',
  showCosts: true,
})
const readOnly = useTripReadOnly()

const emit = defineEmits<{
  (e: 'openBooking', id: string): void
}>()

const GROUP_ORDER: ReadonlyArray<{ key: string; label: string }> = [
  { key: 'flight', label: 'Flights' },
  { key: 'hotel', label: 'Hotels' },
  { key: 'restaurant', label: 'Restaurants' },
  { key: 'activity', label: 'Activities' },
  { key: 'generic', label: 'Other' },
]

interface Group {
  key: string
  label: string
  rows: SheetBookingRow[]
  total: string
}

const groups = computed<Group[]>(() => {
  const buckets = new Map<string, SheetBookingRow[]>()
  for (const row of props.bookings) {
    const key = row.type ?? 'other'
    const arr = buckets.get(key) ?? []
    arr.push(row)
    buckets.set(key, arr)
  }
  const ordered: Group[] = []
  for (const meta of GROUP_ORDER) {
    const rows = buckets.get(meta.key)
    if (!rows) continue
    ordered.push({
      key: meta.key,
      label: meta.label,
      rows,
      total: totalText(rows),
    })
    buckets.delete(meta.key)
  }
  for (const [key, rows] of buckets.entries()) {
    ordered.push({
      key,
      label: key.charAt(0).toUpperCase() + key.slice(1),
      rows,
      total: totalText(rows),
    })
  }
  return ordered
})

const total = computed(() => totalText(props.bookings))

/** Two currencies have no common sum here, so each one keeps its own amount. */
function totalText(rows: ReadonlyArray<SheetBookingRow>): string {
  const sums = new Map<string, number>()
  for (const { amount, currency } of rows) {
    if (!amount) continue
    // A person can type "eur" in the booking form.
    const code = toCurrencyCode(currency) || toCurrencyCode(props.currency)
    sums.set(code, (sums.get(code) ?? 0) + amount)
  }
  if (sums.size === 0) return formatMoney(0, toCurrencyCode(props.currency))
  return [...sums].map(([code, sum]) => formatMoney(sum, code)).join(' + ')
}

/** Shows the cents only when there are some. */
function formatMoney(value: number, ccy: string): string {
  // A sum such as 0.3 - 0.1 - 0.2 is not exactly zero.
  const amount = Math.round(value * 1000) / 1000 || 0
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: ccy,
      ...(Number.isInteger(amount) && { maximumFractionDigits: 0 }),
    }).format(amount)
  } catch {
    return `${ccy} ${amount}`
  }
}
</script>

<template>
  <section class="bookings-tab" aria-label="Bookings">
    <header class="bookings-tab__head">
      <div>
        <h2 class="bookings-tab__title">
          <FieldIcon name="booking" /> Bookings
        </h2>
        <p class="bookings-tab__subtitle">
          {{ countText(bookings.length, 'booking', 'bookings') }}
        </p>
      </div>
      <div class="bookings-tab__head-actions">
        <div v-if="showCosts" class="bookings-tab__total">
          <span class="bookings-tab__total-label">Total</span>
          <span class="bookings-tab__total-amount mono">{{ total }}</span>
        </div>
        <button
          v-if="!readOnly"
          type="button"
          class="bookings-tab__add"
          @click="emit('openBooking', 'new')"
        >
          <FieldIcon name="add" /> Add booking
        </button>
      </div>
    </header>

    <div v-if="!bookings.length" class="bookings-tab__empty">
      <FieldIcon name="empty" />
      {{
        readOnly
          ? 'This trip has no bookings.'
          : 'No bookings yet. Add a flight, a hotel, a table or a ticket.'
      }}
    </div>

    <div v-for="group in groups" :key="group.key" class="bookings-tab__group">
      <div class="bookings-tab__group-head">
        <h3>{{ group.label }}</h3>
        <span v-if="showCosts" class="mono">{{ group.total }}</span>
      </div>
      <ul class="bookings-tab__list">
        <li v-for="row in group.rows" :key="row.id">
          <div
            class="bookings-tab__row"
            role="button"
            tabindex="0"
            @click="emit('openBooking', row.id)"
            @keydown.enter.prevent="emit('openBooking', row.id)"
          >
            <span
              class="bookings-tab__chip"
              :class="{
                'bookings-tab__chip--confirmed': row.status === 'confirmed',
              }"
            >
              {{ bookingStatusText(row.status) }}
            </span>
            <span class="bookings-tab__row-body">
              <span class="bookings-tab__row-title">{{ row.title }}</span>
              <span v-if="row.meta" class="bookings-tab__row-meta">{{
                row.meta
              }}</span>
            </span>
            <span class="bookings-tab__row-right">
              <span v-if="row.dateLabel" class="bookings-tab__row-date mono">
                {{ row.dateLabel }}
              </span>
              <span v-if="showCosts" class="bookings-tab__row-amount mono">
                {{
                  formatMoney(
                    row.amount,
                    toCurrencyCode(row.currency) || toCurrencyCode(currency),
                  )
                }}
              </span>
            </span>
          </div>
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.bookings-tab {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 16px;
  color: var(--color-ink);
  font-family: var(--font-body);
}

.bookings-tab__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 12px;
  border-bottom: 1px dashed var(--color-rule);
}

.bookings-tab__title {
  font-family: var(--font-display);
  font-size: var(--text-xl);
  margin: 0;
}

.bookings-tab__subtitle {
  margin: 2px 0 0;
  color: var(--color-ink-dim);
  font-size: var(--text-xs);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.bookings-tab__head-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-left: auto;
}

.bookings-tab__total {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
}

.bookings-tab__add {
  flex: none;
  min-height: 44px;
  padding: 8px 12px;
  border: 1px solid var(--color-ink);
  border-radius: var(--radius-stamp);
  background: var(--color-ink);
  color: var(--color-on-accent);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  font-weight: 600;
  cursor: pointer;
}

.bookings-tab__add:focus-visible {
  outline: 2px solid var(--color-accent-primary);
  outline-offset: 2px;
}

.bookings-tab__total-label {
  font-size: var(--text-xs);
  color: var(--color-ink-dim);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.bookings-tab__total-amount {
  font-family: var(--font-mono);
  font-size: var(--text-lg);
  color: var(--color-ink);
}

.bookings-tab__empty {
  padding: 24px 12px;
  text-align: center;
  color: var(--color-ink-dim);
  border: 1px dashed var(--color-rule);
  border-radius: var(--radius-card);
  background: var(--color-surface);
}

.bookings-tab__group {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.bookings-tab__group-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 0 2px 6px;
}

.bookings-tab__group-head h3 {
  font-family: var(--font-display);
  font-size: var(--text-base);
  margin: 0;
  color: var(--color-ink);
}

.bookings-tab__total-amount,
.bookings-tab__group-head .mono {
  text-align: end;
}

.bookings-tab__group-head .mono {
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  color: var(--color-pencil);
}

.bookings-tab__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
}

.bookings-tab__row {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 10px;
  padding: 10px 8px;
  border-top: 1px solid var(--color-rule);
  cursor: pointer;
  min-height: 44px;
}

li:last-child > .bookings-tab__row {
  border-bottom: 1px solid var(--color-rule);
}

.bookings-tab__row:hover,
.bookings-tab__row:focus-visible {
  background: color-mix(in oklch, var(--color-accent-primary) 6%, transparent);
  outline: none;
}

.bookings-tab__chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: var(--text-xs);
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--color-edge);
  color: var(--color-ink-dim);
  background: var(--color-surface);
  font-family: var(--font-body);
  min-width: 48px;
}

.bookings-tab__chip--confirmed {
  color: var(--color-accent-success);
  border-color: var(--color-accent-success);
}

.bookings-tab__row-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.bookings-tab__row-title {
  font-family: var(--font-display);
  font-size: var(--text-base);
  color: var(--color-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.bookings-tab__row-meta {
  font-size: var(--text-xs);
  color: var(--color-ink-dim);
}

.bookings-tab__row-right {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
}

.bookings-tab__row-date {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--color-pencil);
}

.bookings-tab__row-amount {
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  color: var(--color-ink);
}

.mono {
  font-family: var(--font-mono);
}
</style>
