<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton, PaperSheet, PaperTag } from '@/shared/ui/paper'
import { dayWords } from '@/shared/date-words'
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

/** `2027-05-10T10:00` as "Mon 10 May". Other text stays as it is. */
function dateText(label: string): string {
  return /^\d{4}-\d{2}-\d{2}/.test(label) ? dayWords(label.slice(0, 10)) : label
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
  <section aria-label="Bookings">
    <PaperSheet class="bookings-tab">
      <header class="bookings-tab__head">
        <div>
          <h2>Bookings</h2>
          <small>{{ countText(bookings.length, 'booking', 'bookings') }}</small>
        </div>
        <div v-if="showCosts" class="bookings-tab__total">
          <small>Total</small>
          <strong class="bookings-tab__total-amount">{{ total }}</strong>
        </div>
      </header>

      <PaperButton
        v-if="!readOnly"
        kind="primary"
        class="bookings-tab__add"
        @click="emit('openBooking', 'new')"
      >
        <FieldIcon name="add" /> Add booking
      </PaperButton>

      <p v-if="!bookings.length" class="bookings-tab__empty">
        <FieldIcon name="empty" />
        {{
          readOnly
            ? 'This trip has no bookings.'
            : 'No bookings yet. Add a flight, a hotel, a table or a ticket.'
        }}
      </p>

      <div v-for="group in groups" :key="group.key">
        <div class="bookings-tab__group-head">
          <h3>{{ group.label }}</h3>
          <span v-if="showCosts">{{ group.total }}</span>
        </div>
        <ul>
          <li v-for="row in group.rows" :key="row.id">
            <div
              class="bookings-tab__row"
              role="button"
              tabindex="0"
              @click="emit('openBooking', row.id)"
              @keydown.enter.prevent="emit('openBooking', row.id)"
            >
              <span class="bookings-tab__row-body">
                <strong>{{ row.title }}</strong>
                <small v-if="row.dateLabel || row.meta">
                  {{
                    [row.dateLabel && dateText(row.dateLabel), row.meta]
                      .filter(Boolean)
                      .join(' · ')
                  }}
                </small>
              </span>
              <span class="bookings-tab__row-right">
                <PaperTag
                  class="bookings-tab__chip"
                  :stamp="row.status === 'confirmed'"
                >
                  {{ bookingStatusText(row.status) }}
                </PaperTag>
                <small v-if="showCosts">
                  {{
                    formatMoney(
                      row.amount,
                      toCurrencyCode(row.currency) || toCurrencyCode(currency),
                    )
                  }}
                </small>
              </span>
            </div>
          </li>
        </ul>
      </div>
    </PaperSheet>
  </section>
</template>

<style scoped>
.bookings-tab {
  padding-block: var(--paper-gap) var(--paper-section);
}

.bookings-tab__head,
.bookings-tab__group-head,
.bookings-tab__row {
  display: flex;
  justify-content: space-between;
  gap: var(--paper-gap);
}

.bookings-tab__head {
  flex-wrap: wrap;
  align-items: flex-end;
}

h2 {
  color: inherit;
  font: var(--paper-title);
}

.bookings-tab__total {
  display: grid;
  justify-items: end;
  margin-inline-start: auto;
  text-align: end;
}

.bookings-tab__empty {
  color: var(--paper-quiet);
  text-align: center;
}

.bookings-tab__group-head {
  align-items: baseline;
  border-block-start: var(--paper-fold);
  padding-block-start: var(--paper-gap);
}

.bookings-tab__group-head h3,
.bookings-tab__group-head span {
  color: inherit;
  font: var(--paper-text);
  font-weight: 700;
}

.bookings-tab__group-head span {
  text-align: end;
}

ul {
  list-style: none;
}

.bookings-tab__row {
  min-block-size: var(--paper-hit);
  border-block-end: var(--paper-line);
  border-color: var(--paper-rule);
  padding-block: var(--paper-gap);
  cursor: pointer;
}

.bookings-tab__row-body,
.bookings-tab__row-right {
  display: grid;
  align-content: start;
  gap: var(--paper-unit);
}

.bookings-tab__row-body {
  min-inline-size: 0;
  overflow-wrap: anywhere;
}

.bookings-tab__row-right {
  justify-items: end;
  text-align: end;
}
</style>
