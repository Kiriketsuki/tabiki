<script setup lang="ts">
import { timeWords } from '@/shared/date-words'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { ref } from 'vue'
import type { OverlapEntry } from '@/domains/trip-data/types/import-types'

interface Props {
  overlaps: OverlapEntry[]
}

defineProps<Props>()
const expanded = ref(false)
</script>

<template>
  <div
    v-if="overlaps.length > 0"
    class="overlaps"
    role="alert"
    aria-live="polite"
  >
    <button
      type="button"
      :aria-expanded="expanded"
      @click="expanded = !expanded"
    >
      <FieldIcon name="warning" />
      <span>
        {{
          overlaps.length === 1
            ? 'Two stops are at the same time'
            : `${overlaps.length} pairs of stops are at the same time`
        }}
      </span>
      <FieldIcon :name="expanded ? 'up' : 'down'" />
    </button>

    <ul v-if="expanded">
      <li v-for="(overlap, i) in overlaps" :key="i">
        <strong>{{
          timeWords(overlap.overlapStart, overlap.overlapEnd)
        }}</strong
        >: {{ overlap.itemA }} and {{ overlap.itemB }}
      </li>
    </ul>
  </div>
</template>

<style scoped>
.overlaps button {
  display: flex;
  align-items: center;
  gap: var(--paper-gap);
  inline-size: 100%;
  min-block-size: var(--paper-hit);
  color: var(--paper-pen);
  text-align: start;
  cursor: pointer;
}

.overlaps button span {
  flex: 1;
}

.overlaps svg {
  flex: none;
  inline-size: var(--paper-section);
  block-size: var(--paper-section);
}

.overlaps li {
  padding-block: var(--paper-gap);
  border-block-start: var(--paper-line);
}
</style>
