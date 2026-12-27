<script setup lang="ts">
import { computed, ref } from 'vue'
import { parseFolder } from '@/lib/trkip-format'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import {
  PaperBar,
  PaperButton,
  PaperChoice,
  PaperField,
  PaperMap,
  PaperMessage,
  PaperNote,
  PaperPage,
  PaperRow,
  PaperSheet,
  PaperTag,
  PaperTicket,
  PaperTitle,
  PaperWindow,
} from '@/shared/ui/paper'

const files = import.meta.glob<string>(
  '/tests/fixtures/portugal-sample/*.trkip',
  { eager: true, query: '?raw', import: 'default' },
)
const { data } = parseFolder(
  new Map(
    Object.entries(files).map(([path, raw]) => [path.split('/').pop()!, raw]),
  ),
)
if (!data) throw new Error('The Portugal sample did not load.')
const { days, trip } = data
const flight = trip.bookings![0]
const tab = ref('Plan')
const tabs = ['Plan', 'Bookings', 'Budget'].map((value) => ({
  label: value,
  value,
  panel: 'index',
}))
const active = ref<number>()
const openDay = computed(() => days[active.value ?? 0])
const booking = computed(() =>
  trip.bookings?.find((entry) =>
    entry.item_ids?.includes(openDay.value.items[0].id),
  ),
)
const notes = ref(days.map((item) => item.items[1].name))
const other =
  document.documentElement.dataset.theme === 'dark' ? 'day' : 'night'
</script>

<template>
  <PaperPage>
    <PaperSheet>
      <PaperTitle hand :title="trip.name" detail="10 to 16 May 2027 · 7 days" />
      <PaperMap>
        <svg
          viewBox="0 0 280 100"
          width="100%"
          height="100%"
          role="img"
          aria-label="Flight to Lisbon"
        >
          <path
            d="M0 74Q44 45 96 62T181 78Q233 73 260 0H280V100H0Z"
            fill="var(--paper-panel)"
          />
          <path
            d="M0 74Q44 45 96 62T181 78Q233 73 260 0M40 0L86 58M2 14L161 84M61 0L106 58L186 8L204 70"
            fill="none"
            stroke="var(--paper-rule)"
          />
          <path
            d="M151 20L146 44L129 58L119 60"
            fill="none"
            stroke="var(--paper-pen)"
            stroke-width="2"
          />
          <g fill="var(--paper-ink)" font-size="13">
            <circle cx="151" cy="20" r="4" />
            <text x="161" y="24">Lisbon Airport</text>
            <circle cx="119" cy="60" r="4" />
            <text x="109" y="64" text-anchor="end">Rossio Square</text>
          </g>
        </svg>
        <template #margin
          ><span>Day 1</span><span>{{ days[0].title }}</span></template
        >
      </PaperMap>
      <PaperChoice v-model="tab" tabs :items="tabs" :aria-label="trip.name" />
      <div id="index" role="tabpanel" :aria-label="tab">
        <div v-if="tab === 'Plan'" class="paper-index">
          <PaperRow
            v-for="(day, i) in days"
            :id="'day-' + day.day_number"
            :key="day.date"
            hand
            :label="'Day ' + day.day_number"
            :name="day.title ?? ''"
            :detail="day.date.slice(-2) + ' May'"
            :time="day.items[0].time_start"
            :meta="day.items.length + ' stops'"
            :aria-current="i === 3 ? 'date' : undefined"
            aria-haspopup="dialog"
            @click="active = i"
          />
        </div>
        <PaperButton v-else-if="tab === 'Bookings'" @click="active = 0">{{
          flight.name
        }}</PaperButton>
        <PaperMessage v-else
          >{{ flight.name }} · {{ flight.cost_amount }}
          {{ flight.cost_currency }}
          <template #action
            ><PaperButton @click="tab = 'Plan'">Plan</PaperButton></template
          >
        </PaperMessage>
      </div>
    </PaperSheet>
    <template #navigation>
      <PaperBar>
        <a href="#day-4" @click="tab = 'Plan'"
          ><FieldIcon name="clock" />Today</a
        >
        <a href="#plan" aria-current="page" @click="tab = 'Plan'"
          ><FieldIcon name="map" />Trips</a
        >
        <button type="button" disabled><FieldIcon name="add" />Add stop</button>
        <a :href="'?edition=' + other"><FieldIcon name="settings" />Settings</a>
      </PaperBar>
    </template>
    <PaperWindow
      :open="active !== undefined"
      :title="openDay.items[0].name"
      @close="active = undefined"
    >
      <PaperTicket v-if="booking" :code="booking.confirmation_code">
        <strong>{{ booking.provider }}</strong>
        <p>{{ booking.name }}</p>
        <PaperTag v-if="booking.status === 'confirmed'" stamp>Booked</PaperTag>
        <template #copy
          ><PaperButton kind="quiet" disabled>Copy</PaperButton></template
        >
      </PaperTicket>
      <PaperMessage v-else kind="empty">No bookings yet</PaperMessage>
      <PaperNote :text="notes[active ?? 0]" />
      <PaperField v-model="notes[active ?? 0]" label="Note" />
      <template #actions>
        <PaperButton kind="primary" @click="active = undefined"
          >Close</PaperButton
        >
      </template>
    </PaperWindow>
  </PaperPage>
</template>
