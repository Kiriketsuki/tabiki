<script setup lang="ts">
import DayInkStrip from './DayInkStrip.vue'
import ItemInlineEditor from './ItemInlineEditor.vue'
import type { PersistedItem } from '../models/persisted'

export interface PlanDay {
  id: string
  dateISO: string
  label: string
  items: ReadonlyArray<PersistedItem>
}

interface Props {
  days: ReadonlyArray<PlanDay>
  todayId?: string | null
  selectedItemId?: string | null
}

withDefaults(defineProps<Props>(), {
  todayId: null,
  selectedItemId: null,
})

const emit = defineEmits<{
  (e: 'selectItem', id: string): void
  (
    e: 'updateItem',
    payload: { itemId: string; patch: Record<string, unknown> },
  ): void
  (e: 'escalateItem', id: string): void
  (e: 'collapseItem'): void
  (e: 'addDay'): void
}>()

const expandedItemId = defineModel<string | null>('expandedItemId', {
  default: null,
})

const rowRefs = new Map<string, HTMLElement>()
const setRowRef = (id: string) => (el: unknown) => {
  if (el instanceof HTMLElement) rowRefs.set(id, el)
  else rowRefs.delete(id)
}

const handleSelect = (itemId: string) => {
  expandedItemId.value = expandedItemId.value === itemId ? null : itemId
}
</script>

<template>
  <div class="plan-day-stack">
    <article
      v-for="day in days"
      :key="day.id"
      class="plan-day-stack__day"
      :class="{ 'plan-day-stack__day--today': day.id === todayId }"
    >
      <header class="plan-day-stack__head">
        <h3 class="plan-day-stack__title">{{ day.label }}</h3>
        <span class="plan-day-stack__date mono">{{ day.dateISO }}</span>
      </header>
      <DayInkStrip
        :items="day.items"
        :day-label="day.label"
        :selected-item-id="expandedItemId"
        @select-item="handleSelect"
      />
      <div v-if="expandedItemId" class="plan-day-stack__expanded">
        <template v-for="item in day.items" :key="`expand-${item.id}`">
          <div
            v-if="item.id === expandedItemId"
            :ref="setRowRef(item.id)"
            class="plan-day-stack__expanded-row"
          >
            <ItemInlineEditor
              :item="item"
              @update="
                (patch) => emit('updateItem', { itemId: item.id, patch })
              "
              @escalate="() => emit('escalateItem', item.id)"
              @close="expandedItemId = null"
            />
          </div>
        </template>
      </div>
    </article>

    <!-- + Add day card -->
    <button
      type="button"
      class="plan-day-stack__add-day"
      aria-label="Add a new day"
      @click="emit('addDay')"
    >
      <span class="plan-day-stack__add-day-icon" aria-hidden="true">+</span>
      <span class="plan-day-stack__add-day-label">Add day</span>
    </button>
  </div>
</template>

<style scoped>
.plan-day-stack {
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding: 0 12px 80px;
}

.plan-day-stack__day {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 12px;
  border-top: 1px dashed var(--color-rule);
}

.plan-day-stack__day--today {
  border-top-style: solid;
  border-top-color: var(--color-accent-primary);
}

.plan-day-stack__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.plan-day-stack__title {
  margin: 0;
  font-family: var(--font-display);
  font-size: var(--text-lg);
  color: var(--color-ink);
}

.plan-day-stack__date {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--color-pencil);
}

.plan-day-stack__expanded {
  padding: 4px 0 0;
}

.plan-day-stack__expanded-row {
  margin: 8px 0 0 28px;
}

.plan-day-stack__add-day {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  padding: 16px;
  border: 2px dashed var(--color-rule);
  border-radius: var(--radius-paper);
  background: transparent;
  color: var(--color-ink-dim);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  cursor: pointer;
  transition:
    border-color var(--motion-feedback) var(--ease-standard),
    color var(--motion-feedback) var(--ease-standard);
}

.plan-day-stack__add-day:hover {
  border-color: var(--color-accent-primary);
  color: var(--color-accent-primary);
}

.plan-day-stack__add-day:focus-visible {
  outline: 2px solid var(--color-accent-primary);
  outline-offset: 2px;
}

.plan-day-stack__add-day-icon {
  font-size: var(--text-lg);
  font-weight: 600;
  line-height: 1;
}

.plan-day-stack__add-day-label {
  font-family: var(--font-body);
}

.mono {
  font-family: var(--font-mono);
}
</style>
