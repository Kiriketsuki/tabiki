<script setup lang="ts">
import { ref } from 'vue'
import { PaperButton } from '@/shared/ui/paper'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'

const props = defineProps<{
  linkedItems: readonly PersistedItem[]
  linkedItemIds: readonly string[]
  days: readonly PersistedDay[]
  itemsByDayId: ReadonlyMap<string, readonly PersistedItem[]>
  readOnly: boolean
}>()

const emit = defineEmits<{ toggle: [item: PersistedItem] }>()

// The other stops are a task for home. They start open only with no stop yet.
const otherOpen = ref(props.linkedItems.length === 0)

function dayLabel(item: PersistedItem): string {
  const day = props.days.find((candidate) => candidate.id === item.day_id)
  return day ? `Day ${day.day_number}` : 'Unknown day'
}
</script>

<template>
  <section class="booking-stops">
    <div>
      <h2>Stops with this booking</h2>
      <small v-if="!readOnly">Add the stops that belong to this booking.</small>
    </div>

    <div>
      <div
        v-for="item in linkedItems"
        :key="item.id"
        class="stop-row"
        data-stop-row
      >
        <div>
          <p>{{ item.name }}</p>
          <small>{{ dayLabel(item) }} · {{ item.type }}</small>
        </div>
        <PaperButton v-if="!readOnly" @click="emit('toggle', item)">
          Remove
        </PaperButton>
      </div>
      <p v-if="linkedItems.length === 0">
        {{ readOnly ? 'No stop has this booking.' : 'No stops yet.' }}
      </p>
    </div>

    <details
      v-if="!readOnly"
      :open="otherOpen"
      @toggle="otherOpen = ($event.target as HTMLDetailsElement).open"
    >
      <summary>Other stops</summary>
      <div v-for="day in days" :key="day.id">
        <p class="stop-day">
          Day {{ day.day_number
          }}<template v-if="day.title">
            · <span class="tabiki-hand">{{ day.title }}</span>
          </template>
        </p>
        <div
          v-for="item in itemsByDayId.get(day.id) ?? []"
          :key="item.id"
          class="stop-row"
          data-stop-row
        >
          <div>
            <p>{{ item.name }}</p>
            <small>{{ item.time_start ?? 'All day' }}</small>
          </div>
          <PaperButton @click="emit('toggle', item)">
            {{ linkedItemIds.includes(item.id) ? 'Added' : 'Add' }}
          </PaperButton>
        </div>
      </div>
    </details>
  </section>
</template>

<style scoped>
.booking-stops {
  display: grid;
  gap: var(--paper-gap);
  border-block-start: var(--paper-fold);
  padding-block-start: var(--paper-gap);
}

summary {
  min-block-size: var(--paper-hit);
  align-content: center;
  cursor: pointer;
}

h2,
summary,
.stop-day {
  font: var(--paper-text);
  font-weight: 700;
}

.stop-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--paper-gap);
  border-block-end: var(--paper-line);
  border-color: var(--paper-rule);
  padding-block: var(--paper-unit);
}

.stop-row > div {
  min-inline-size: 0;
  overflow-wrap: anywhere;
}

.stop-row small {
  display: block;
}

/* The word of the button stays whole beside a long name. */
.stop-row > button {
  flex: none;
}
</style>
