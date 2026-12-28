<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { computed } from 'vue'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'

const props = defineProps<{
  modelValue: readonly string[]
  items: readonly PersistedItem[]
  days: readonly PersistedDay[]
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string[]]
}>()

const dayById = computed(() => new Map(props.days.map((day) => [day.id, day])))

const orderedItems = computed(() =>
  [...props.items].sort((left, right) => {
    const leftDay = dayById.value.get(left.day_id)?.day_number ?? 0
    const rightDay = dayById.value.get(right.day_id)?.day_number ?? 0
    if (leftDay !== rightDay) return leftDay - rightDay
    return left.sort_order - right.sort_order
  }),
)

function toggle(itemId: string): void {
  const next = new Set(props.modelValue)
  if (next.has(itemId)) {
    next.delete(itemId)
  } else {
    next.add(itemId)
  }
  emit('update:modelValue', [...next])
}
</script>

<template>
  <div class="booking-stack">
    <div v-for="item in orderedItems" :key="item.id" class="link-row">
      <div>
        <p>{{ item.name }}</p>
        <small>
          Day {{ dayById.get(item.day_id)?.day_number ?? '–' }} ·
          <FieldIcon :name="item.type" /> {{ item.type }}
          <template v-if="item.time_start"> · {{ item.time_start }} </template>
        </small>
      </div>

      <label class="paper-check">
        <input
          type="checkbox"
          :checked="modelValue.includes(item.id)"
          @change="toggle(item.id)"
        />
        <span>
          {{ modelValue.includes(item.id) ? 'Added' : 'Add' }}
          <span class="sr-only">{{ item.name }}</span>
        </span>
      </label>
    </div>
  </div>
</template>

<style scoped>
.link-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--paper-gap);
  padding-block-end: var(--paper-gap);
  border-block-end: var(--paper-line);
}
</style>
