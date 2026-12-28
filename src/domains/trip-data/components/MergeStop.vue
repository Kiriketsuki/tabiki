<script setup lang="ts">
import { timeWords } from '@/shared/date-words'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { durationText } from '@/domains/today/today-text'
import type { Item } from '@/lib/trkip-format'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'

/** The words of a stop. A stop that both trips have needs no box beside them. */
defineProps<{
  item: Item | PersistedItem
  side?: 'yours' | 'incoming'
  /** What the page says about a stop without a box. */
  note?: string
  /** What tells the stop apart from the other version of it. */
  differences?: readonly string[]
}>()
</script>

<template>
  <span class="merge-stop">
    <bdi dir="auto" class="merge-stop__name">{{ item.name }}</bdi>
    <small>
      <!-- The column or the line at the side shows it to the eye. -->
      <span v-if="side" class="sr-only">{{
        side === 'yours' ? 'yours' : 'from the file'
      }}</span>
      <span v-if="item.time_start" class="merge-stop__time">
        {{ timeWords(item.time_start, item.time_end) }}
      </span>
      <span v-else-if="item.duration" class="merge-stop__time">
        {{ durationText(item.duration) }}
      </span>
      <span
        ><FieldIcon :name="item.category === 'flight' ? 'flight' : item.type" />
        {{ item.type }}</span
      >
      <span v-if="item.category">{{ item.category }}</span>
      <span v-if="note">{{ note }}</span>
    </small>
    <bdi
      v-for="text in differences"
      :key="text"
      dir="auto"
      class="merge-stop__difference"
      >{{ text }}</bdi
    >
  </span>
</template>

<style scoped>
.merge-stop {
  min-inline-size: 0;
  overflow-wrap: anywhere;
}

.merge-stop small {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--paper-gap);
}

.merge-stop__time {
  color: var(--paper-ink);
  font-weight: 700;
}

.merge-stop small svg {
  inline-size: var(--paper-margin);
  block-size: var(--paper-margin);
  vertical-align: middle;
}

.merge-stop__difference {
  display: block;
  font: var(--paper-small);
  font-weight: 700;
}
</style>
