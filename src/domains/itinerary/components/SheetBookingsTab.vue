<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton, PaperSheet, PaperTag } from '@/shared/ui/paper'
import { toCurrencyCode } from '@/shared/currency-options'
import type { BookingStatus } from '@/domains/booking/models/booking-types'
import {
  bookingStatusText,
  countText,
} from '@/domains/booking/services/booking-words'
import {
  computed,
  onMounted,
  onUnmounted,
  ref,
  useTemplateRef,
  watch,
} from 'vue'
import { totalWords } from '@/domains/booking/services/cost-words'
import { priceWords } from '@/shared/price-words'
import type { NextBooking } from '@/domains/today/next-booking'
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
  /** The first booking that has not started. Missing after the last one. */
  next?: NextBooking
}

const props = withDefaults(defineProps<Props>(), {
  currency: 'USD',
  showCosts: true,
  next: undefined,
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

const root = useTemplateRef<HTMLElement>('root')
const nextLine = useTemplateRef<HTMLElement>('nextLine')
/** The list starts without its next booking in sight, so a line leads to it. */
const isNextAway = ref(false)

function findNext(): void {
  const list = root.value
  const page = list?.closest<HTMLElement>('[role="tabpanel"]')
  const row =
    props.next &&
    list?.querySelector(`[data-booking-id="${CSS.escape(props.next.id)}"]`)
  if (!page || !row) {
    isNextAway.value = false
    return
  }
  // The place in the list counts and not the scroll. The line itself moves the
  // rows, so its height does not count either.
  const top = page.getBoundingClientRect().top - page.scrollTop
  const end = row.getBoundingClientRect().bottom - top
  isNextAway.value =
    end - (nextLine.value?.offsetHeight ?? 0) > page.clientHeight
}

let observer: ResizeObserver | undefined
onMounted(() => {
  findNext()
  const page = root.value?.closest('[role="tabpanel"]')
  if (!page || !root.value || typeof ResizeObserver === 'undefined') return
  observer = new ResizeObserver(findNext)
  observer.observe(page)
  observer.observe(root.value)
})
onUnmounted(() => observer?.disconnect())
watch([() => props.next?.id, () => props.bookings], findNext, { flush: 'post' })
</script>

<template>
  <section ref="root" aria-label="Bookings">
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

      <button
        v-if="next && isNextAway"
        ref="nextLine"
        type="button"
        class="bookings-tab__next paper-list__pair"
        @click="emit('openBooking', next.id)"
      >
        <span class="bookings-tab__next-name">
          Next: <bdi dir="auto">{{ next.name }}</bdi>
        </span>
        <small>{{ next.when }}</small>
      </button>

      <div v-for="group in groups" :key="group.key">
        <div class="bookings-tab__group-head">
          <h2>{{ group.label }}</h2>
          <span v-if="showCosts && group.rows.length > 1">{{
            group.total
          }}</span>
        </div>
        <ul>
          <li v-for="row in group.rows" :key="row.id">
            <button
              class="bookings-tab__row"
              :data-booking-id="row.id"
              type="button"
              @click="emit('openBooking', row.id)"
            >
              <span class="bookings-tab__line paper-list__pair">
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
              <span class="bookings-tab__line paper-list__pair">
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
            </button>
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

/* On a narrow list the name takes its own line above the day and time. */
.bookings-tab__next {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--paper-gap);
  inline-size: 100%;
  min-block-size: var(--paper-hit);
  border-block-start: var(--paper-fold);
  text-align: start;
  cursor: pointer;
}

.bookings-tab__next-name {
  min-inline-size: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: var(--paper-name-wrap, nowrap);
  font-weight: 700;
}

.bookings-tab__next > small {
  flex: none;
}

.bookings-tab__empty {
  color: var(--paper-quiet);
}

.bookings-tab__group-head {
  align-items: baseline;
  border-block-start: var(--paper-fold);
  padding-block-start: var(--paper-gap);
}

.bookings-tab__group-head h2,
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
  grid-template-columns: minmax(0, 1fr);
  width: 100%;
  text-align: start;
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
  max-inline-size: 100%;
  margin-inline-start: auto;
}
</style>
