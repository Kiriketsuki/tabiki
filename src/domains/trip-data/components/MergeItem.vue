<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { durationText } from '@/domains/today/today-text'
interface ItemShape {
  id: string
  name: string
  type: string
  time_start?: string | null
  time_end?: string | null
  duration?: number | null
  category?: string | null
}

interface Props {
  item: ItemShape
  side: 'yours' | 'incoming'
  kept: boolean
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
    <span>
      <bdi dir="auto" class="merge-item__name">{{ item.name }}</bdi>
      <small>
        <!-- The column or the line at the side shows it to the eye. -->
        <span class="sr-only">{{
          side === 'yours' ? 'yours' : 'from the file'
        }}</span>
        <span v-if="item.time_start" class="merge-item__time">
          {{ item.time_start }}{{ item.time_end ? `–${item.time_end}` : '' }}
        </span>
        <span v-else-if="item.duration" class="merge-item__time">
          {{ durationText(item.duration) }}
        </span>
        <span
          ><FieldIcon
            :name="item.category === 'flight' ? 'flight' : item.type"
          />
          {{ item.type }}</span
        >
        <span v-if="item.category">{{ item.category }}</span>
      </small>
    </span>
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

.merge-item[aria-checked='false'] .merge-item__name {
  color: var(--paper-quiet);
  text-decoration: line-through;
}

.merge-item small {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--paper-gap);
}

.merge-item__time {
  color: var(--paper-ink);
  font-weight: 700;
}

.merge-item small svg {
  inline-size: var(--paper-margin);
  block-size: var(--paper-margin);
  vertical-align: middle;
}
</style>
