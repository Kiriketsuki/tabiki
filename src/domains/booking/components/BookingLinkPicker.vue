<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton } from '@/shared/ui/paper'
import { computed, ref } from 'vue'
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

/** A trip can have 40 stops, and most of them have nothing to do with this booking. */
const isOpen = ref(false)
/** A stop that a person takes off stays in sight, so a second tap brings it back. */
const inSight = ref<ReadonlySet<string>>(new Set(props.modelValue))
const shownItems = computed(() =>
  isOpen.value
    ? orderedItems.value
    : orderedItems.value.filter(({ id }) => inSight.value.has(id)),
)

function toggleList(): void {
  isOpen.value = !isOpen.value
  if (!isOpen.value) inSight.value = new Set(props.modelValue)
}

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
  <div class="link-list">
    <div v-for="item in shownItems" :key="item.id" class="link-row">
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
    <p v-if="shownItems.length === 0">No stops yet.</p>
    <PaperButton
      v-if="items.length > 0"
      :aria-expanded="isOpen"
      @click="toggleList"
    >
      {{ isOpen ? 'Show only the chosen stops' : 'Choose stops' }}
    </PaperButton>
  </div>
</template>

<style scoped>
.link-list {
  display: grid;
  gap: var(--paper-gap);
}

.link-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--paper-gap);
  padding-block-end: var(--paper-gap);
  border-block-end: var(--paper-line);
}
</style>
