<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton, PaperSheet, PaperTag } from '@/shared/ui/paper'
import { toCurrencyCode } from '@/shared/currency-options'
import type { BookingStatus } from '@/domains/booking/models/booking-types'
import {
  bookingStatusText,
  countText,
} from '@/domains/booking/services/booking-words'
import { computed } from 'vue'
import { priceWords, totalWords } from '@/domains/booking/services/cost-words'
import { useTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'

export interface SheetBookingRow {
  id: string
  type: string
  title: string
  meta?: string
  /** A shared trip without codes leaves this out. */
  code?: string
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
      total: totalWords(rows, props.currency),
    })
    buckets.delete(meta.key)
  }
  for (const [key, rows] of buckets.entries()) {
    ordered.push({
      key,
      label: key.charAt(0).toUpperCase() + key.slice(1),
      rows,
      total: totalWords(rows, props.currency),
    })
  }
  return ordered
})

const total = computed(() => totalWords(props.bookings, props.currency))
</script>

<template>
  <section aria-label="Bookings">
    <PaperSheet class="bookings-tab">
      <header class="bookings-tab__head">
        <p v-if="bookings.length">
          {{ countText(bookings.length, 'booking', 'bookings')
          }}<template v-if="showCosts"
            >, <strong class="bookings-tab__total-amount">{{ total }}</strong>
          </template>
        </p>
        <p v-else class="bookings-tab__empty">
          {{
            readOnly
              ? 'This trip has no bookings.'
              : 'No bookings yet. Add a flight, a hotel, a table or a ticket.'
          }}
        </p>
        <PaperButton
          v-if="!readOnly"
          aria-label="Add booking"
          @click="emit('openBooking', 'new')"
        >
          <FieldIcon name="add" /> Add
        </PaperButton>
      </header>

      <div v-for="group in groups" :key="group.key">
        <div class="bookings-tab__group-head">
          <h3>{{ group.label }}</h3>
          <span v-if="showCosts && group.rows.length > 1">{{
            group.total
          }}</span>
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
              <span class="bookings-tab__line">
                <strong>{{ row.title }}</strong>
                <span v-if="showCosts && row.amount">
                  {{
                    priceWords(
                      row.amount,
                      toCurrencyCode(row.currency) || toCurrencyCode(currency),
                    )
                  }}
                </span>
              </span>
              <span class="bookings-tab__line">
                <small>
                  {{
                    [row.dateLabel, row.meta, row.code]
                      .filter(Boolean)
                      .join(' · ')
                  }}
                </small>
                <PaperTag
                  class="bookings-tab__chip"
                  :stamp="row.status === 'confirmed'"
                >
                  {{ bookingStatusText(row.status) }}
                </PaperTag>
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
.bookings-tab__line {
  display: flex;
  justify-content: space-between;
  gap: var(--paper-gap);
}

.bookings-tab__head {
  align-items: center;
}

.bookings-tab__head > p {
  flex: 1;
  min-inline-size: 0;
}

/* The button keeps its word on one line beside a long text. */
.bookings-tab__head > button {
  flex: none;
  margin-inline-start: auto;
}

.bookings-tab__empty {
  color: var(--paper-quiet);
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
  display: grid;
  gap: var(--paper-unit);
  min-block-size: var(--paper-hit);
  border-block-end: var(--paper-line);
  border-color: var(--paper-rule);
  padding-block: var(--paper-gap);
  cursor: pointer;
}

/* The dotted line of the next group closes the last row. */
li:last-child > .bookings-tab__row {
  border-block-end: 0;
}

.bookings-tab__line {
  align-items: center;
}

.bookings-tab__line > :first-child {
  min-inline-size: 0;
  overflow-wrap: anywhere;
}

/* The price and the stamp never give way, so the words wrap. */
.bookings-tab__line > :last-child:not(:first-child) {
  flex: none;
  margin-inline-start: auto;
}
</style>
