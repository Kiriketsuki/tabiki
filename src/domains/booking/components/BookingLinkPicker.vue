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
  <div class="space-y-3">
    <div
      v-for="item in orderedItems"
      :key="item.id"
      class="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2"
    >
      <div>
        <p class="text-sm font-medium text-slate-900">{{ item.name }}</p>
        <p class="text-xs text-slate-500">
          Day {{ dayById.get(item.day_id)?.day_number ?? '–' }} ·
          <FieldIcon :name="item.type" /> {{ item.type }}
          <template v-if="item.time_start"> · {{ item.time_start }} </template>
        </p>
      </div>

      <label class="inline-flex items-center gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          class="h-4 w-4 rounded border-slate-300"
          :checked="modelValue.includes(item.id)"
          @change="toggle(item.id)"
        />
        Linked
      </label>
    </div>
  </div>
</template>
