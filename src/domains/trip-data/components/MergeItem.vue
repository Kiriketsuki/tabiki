<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import type { Item } from '@/lib/trkip-format'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import MergeStop from './MergeStop.vue'

interface Props {
  item: Item | PersistedItem
  side: 'yours' | 'incoming'
  kept: boolean
  differences: readonly string[]
}

defineProps<Props>()
const emit = defineEmits<{ toggle: [] }>()
</script>

<template>
  <div
    class="merge-item"
    role="checkbox"
    :aria-checked="kept"
    tabindex="0"
    @click="emit('toggle')"
    @keydown.enter="emit('toggle')"
    @keydown.space.prevent="emit('toggle')"
  >
    <!-- The box shows the state. The whole row is the checkbox. -->
    <span class="merge-item__box" aria-hidden="true">
      <FieldIcon v-if="kept" name="check" />
    </span>
    <MergeStop :item="item" :side="side" :differences="differences" />
  </div>
</template>

<style scoped>
.merge-item {
  display: grid;
  grid-template-columns: var(--paper-section) minmax(0, 1fr);
  gap: var(--paper-gap);
  align-items: center;
  min-block-size: var(--paper-row);
  padding-block: var(--paper-gap);
  border-block-end: var(--paper-line);
  cursor: pointer;
  user-select: none;
}

.merge-item__box {
  display: grid;
  place-items: center;
  inline-size: var(--paper-section);
  block-size: var(--paper-section);
  border: var(--paper-line);
  border-color: var(--paper-quiet);
}

.merge-item[aria-checked='true'] .merge-item__box {
  background: var(--paper-ink);
  color: var(--paper-bg);
}

.merge-item[aria-checked='false'] :deep(.merge-stop__name) {
  color: var(--paper-quiet);
  text-decoration: line-through;
}
</style>
