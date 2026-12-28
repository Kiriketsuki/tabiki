<script setup lang="ts">
import { computed } from 'vue'
import type { Item } from '@/lib/trkip-format'
import FieldIcon from '@/shared/ui/FieldIcon.vue'

const props = defineProps<{ item: Item; hasWarning?: boolean }>()

const icon = computed(() => {
  if (props.hasWarning) return 'warning'
  // The file knows a flight only by its theme.
  return props.item.category === 'flight' ? 'flight' : props.item.type
})
</script>

<template>
  <li class="stop-row" :data-warning="hasWarning || undefined">
    <span class="stop-row__time">
      <template v-if="item.time_start">{{ item.time_start }}</template>
      <small v-if="item.time_start && item.time_end">
        to {{ item.time_end }}
      </small>
    </span>
    <FieldIcon :name="icon" />
    <span>
      <bdi dir="auto">{{ item.name }}</bdi>
      <small v-if="item.category">{{ item.category }}</small>
    </span>
  </li>
</template>

<style scoped>
.stop-row {
  display: grid;
  grid-template-columns: var(
    --paper-stop-columns,
    calc(var(--paper-hit) + var(--paper-margin)) var(--paper-section)
      minmax(0, 1fr)
  );
  gap: var(--paper-gap);
  align-items: center;
  min-block-size: var(--paper-hit);
  border-block-end: var(--paper-line);
}

.stop-row__time {
  grid-column: var(--paper-time-span, auto);
  font-weight: 700;
}

.stop-row small {
  display: block;
}

.stop-row svg {
  inline-size: var(--paper-section);
  block-size: var(--paper-section);
}

.stop-row[data-warning] {
  color: var(--paper-pen);
}
</style>
