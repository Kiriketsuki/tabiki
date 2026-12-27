<script setup lang="ts">
import { isFollowedTripId } from '@/domains/sharing/models/followed-trip'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { PersistedTrip } from '@/domains/trip/models/persisted'
import { usePreferencesStore } from '@/shared/stores/preferences-store'

interface TripRow {
  readonly trip: PersistedTrip
  readonly continent: string
  readonly tags: readonly string[]
}

interface FieldJournalCardProps {
  trips: readonly TripRow[]
  continents: readonly string[]
  tags: readonly string[]
  highlightedTripId?: string | null
}

const props = withDefaults(defineProps<FieldJournalCardProps>(), {
  highlightedTripId: null,
})

const emit = defineEmits<{
  'select-trip': [trip: PersistedTrip]
  'filter-change': [{ continents: string[]; tags: string[] }]
}>()

const preferences = usePreferencesStore()

const selectedContinents = ref<Set<string>>(new Set())
const selectedTags = ref<Set<string>>(new Set())

const position = ref({ ...preferences.fieldJournalPosition })
const collapsed = ref(preferences.fieldJournalCollapsed)

watch(
  () => preferences.fieldJournalPosition,
  (next) => {
    position.value = { ...next }
  },
)

watch(
  () => preferences.fieldJournalCollapsed,
  (next) => {
    collapsed.value = next
  },
)

const filteredTrips = computed<readonly TripRow[]>(() => {
  const cont = selectedContinents.value
  const tg = selectedTags.value
  return props.trips.filter((row) => {
    if (cont.size > 0 && !cont.has(row.continent)) return false
    if (tg.size > 0) {
      for (const t of tg) {
        if (!row.tags.includes(t)) return false
      }
    }
    return true
  })
})

function toggleContinent(continent: string): void {
  const next = new Set(selectedContinents.value)
  if (next.has(continent)) next.delete(continent)
  else next.add(continent)
  selectedContinents.value = next
  emit('filter-change', {
    continents: [...next],
    tags: [...selectedTags.value],
  })
}

function toggleTag(tag: string): void {
  const next = new Set(selectedTags.value)
  if (next.has(tag)) next.delete(tag)
  else next.add(tag)
  selectedTags.value = next
  emit('filter-change', {
    continents: [...selectedContinents.value],
    tags: [...next],
  })
}

function toggleCollapsed(): void {
  const next = !collapsed.value
  collapsed.value = next
  preferences.setFieldJournalCollapsed(next)
}

/* ---------- Drag handling (pointer events) ---------- */

const cardEl = ref<HTMLElement | null>(null)
let dragging = false
let dragOffset = { x: 0, y: 0 }
let activePointerId: number | null = null

function onPointerDown(event: PointerEvent): void {
  if (event.button !== 0) return
  const origin = event.target as HTMLElement | null
  if (origin && origin.closest('button')) return
  const target = event.currentTarget as HTMLElement
  dragging = true
  activePointerId = event.pointerId
  target.setPointerCapture(event.pointerId)
  const rect = cardEl.value?.getBoundingClientRect()
  dragOffset = {
    x: event.clientX - (rect?.left ?? 0),
    y: event.clientY - (rect?.top ?? 0),
  }
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
}

function onPointerMove(event: PointerEvent): void {
  if (!dragging) return
  const parent = cardEl.value?.parentElement
  const parentRect = parent?.getBoundingClientRect()
  if (!parentRect) return
  const nextX = event.clientX - parentRect.left - dragOffset.x
  const nextY = event.clientY - parentRect.top - dragOffset.y
  const maxX = Math.max(0, parentRect.width - (cardEl.value?.offsetWidth ?? 0))
  const maxY = Math.max(
    0,
    parentRect.height - (cardEl.value?.offsetHeight ?? 0),
  )
  position.value = {
    x: Math.max(0, Math.min(nextX, maxX)),
    y: Math.max(0, Math.min(nextY, maxY)),
  }
}

function onPointerUp(event: PointerEvent): void {
  if (!dragging) return
  dragging = false
  const handle = event.target as HTMLElement | null
  if (handle && activePointerId !== null) {
    try {
      handle.releasePointerCapture(activePointerId)
    } catch {
      // ignore
    }
  }
  activePointerId = null
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  preferences.setFieldJournalPosition({ ...position.value })
}

onBeforeUnmount(() => {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
})

function statusDot(trip: PersistedTrip): string {
  if (trip.status === 'planning') return 'field-journal__dot--planning'
  if (trip.status === 'active') return 'field-journal__dot--active'
  if (trip.status === 'completed') return 'field-journal__dot--past'
  return 'field-journal__dot--planning'
}
</script>

<template>
  <section
    ref="cardEl"
    class="field-journal"
    :class="{ 'field-journal--collapsed': collapsed }"
    :style="{
      transform: `translate(${position.x}px, ${position.y}px)`,
    }"
    aria-label="Field Journal"
  >
    <header
      class="field-journal__handle"
      role="button"
      :aria-expanded="!collapsed"
      tabindex="0"
      @pointerdown="onPointerDown"
      @keydown.enter.prevent="toggleCollapsed"
      @keydown.space.prevent="toggleCollapsed"
    >
      <span class="field-journal__handle-grip" aria-hidden="true" />
      <h2 class="field-journal__title">Field Journal</h2>
      <span class="field-journal__count">{{ filteredTrips.length }}</span>
      <button
        type="button"
        class="field-journal__collapse"
        :aria-label="
          collapsed ? 'Expand Field Journal' : 'Collapse Field Journal'
        "
        @click.stop="toggleCollapsed"
      >
        <FieldIcon :name="collapsed ? 'down' : 'up'" />
      </button>
    </header>

    <div class="field-journal__body">
      <slot name="reminder" />
      <div
        v-if="props.continents.length > 0"
        class="field-journal__chips"
        role="group"
        aria-label="Continent filters"
      >
        <button
          v-for="continent in props.continents"
          :key="continent"
          type="button"
          class="field-journal__chip"
          :class="{
            'field-journal__chip--active': selectedContinents.has(continent),
          }"
          :aria-pressed="selectedContinents.has(continent)"
          @click="toggleContinent(continent)"
        >
          {{ continent }}
        </button>
      </div>

      <div
        v-if="props.tags.length > 0"
        class="field-journal__chips field-journal__chips--tags"
        role="group"
        aria-label="Tag filters"
      >
        <button
          v-for="tag in props.tags"
          :key="tag"
          type="button"
          class="field-journal__chip field-journal__chip--tag"
          :class="{
            'field-journal__chip--active': selectedTags.has(tag),
          }"
          :aria-pressed="selectedTags.has(tag)"
          @click="toggleTag(tag)"
        >
          #{{ tag }}
        </button>
      </div>

      <ul class="field-journal__list">
        <li
          v-for="row in filteredTrips"
          :key="row.trip.id"
          :data-trip-id="row.trip.id"
          class="field-journal__row"
          :class="{
            'field-journal__row--active':
              props.highlightedTripId === row.trip.id,
          }"
        >
          <button
            type="button"
            class="field-journal__row-button"
            @click="emit('select-trip', row.trip)"
          >
            <span
              class="field-journal__dot"
              :class="statusDot(row.trip)"
              aria-hidden="true"
            />
            <span class="field-journal__row-meta">
              <span class="field-journal__row-name">{{ row.trip.name }}</span>
              <span class="field-journal__row-sub">
                <template v-if="isFollowedTripId(row.trip.id)">
                  Shared with you ·
                </template>
                {{ row.continent }} · {{ row.trip.start_date }}
              </span>
            </span>
          </button>
        </li>
        <li v-if="filteredTrips.length === 0" class="field-journal__empty">
          {{
            props.trips.length === 0
              ? 'No trips yet. Tap the + button to start or import one.'
              : 'No trips match these filters.'
          }}
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.field-journal {
  position: absolute;
  top: 0;
  left: 0;
  width: min(320px, 92vw);
  max-height: calc(100% - 16px);
  background: var(--color-card);
  color: var(--color-ink);
  border: 1px solid var(--color-border);
  border-radius: 4px;
  box-shadow: var(--shadow-md);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  font-family: var(--font-body);
  z-index: 5;
}

.field-journal__handle {
  display: grid;
  grid-template-columns: auto 1fr auto auto;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  cursor: grab;
  touch-action: none;
  border-bottom: 1px dashed var(--color-rule);
  user-select: none;
}

.field-journal__handle:active {
  cursor: grabbing;
}

.field-journal__handle-grip {
  width: 14px;
  height: 4px;
  border-top: 1px solid var(--color-ink-dim);
  border-bottom: 1px solid var(--color-ink-dim);
}

.field-journal__title {
  margin: 0;
  font-family: var(--font-display);
  font-size: var(--text-sm);
  font-weight: 600;
  letter-spacing: 0.02em;
}

.field-journal__count {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--color-ink-dim);
  padding: 2px 6px;
  border: 1px solid var(--color-rule);
  border-radius: 2px;
}

.field-journal__collapse {
  width: 44px;
  height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  border: none;
  color: var(--color-ink-dim);
  cursor: pointer;
  border-radius: 2px;
}

.field-journal__collapse:hover {
  color: var(--color-ink);
  background: var(--color-border);
}

.field-journal__collapse svg {
  width: 16px;
  height: 16px;
}

.field-journal__body {
  padding: var(--space-3);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  overflow: hidden;
  min-height: 0;
  max-height: 70vh;
  opacity: 1;
  transition:
    max-height var(--motion-panel) var(--ease-standard),
    padding-top var(--motion-panel) var(--ease-standard),
    padding-bottom var(--motion-panel) var(--ease-standard),
    opacity var(--motion-feedback) var(--ease-standard);
}

.field-journal--collapsed .field-journal__body {
  max-height: 0;
  padding-top: 0;
  padding-bottom: 0;
  opacity: 0;
}

.field-journal__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.field-journal__chip {
  font-family: var(--font-body);
  font-size: var(--text-xs);
  font-weight: 500;
  padding: 4px 8px;
  background: transparent;
  color: var(--color-ink-dim);
  border: 1px solid var(--color-edge);
  border-radius: 2px;
  cursor: pointer;
  transition:
    background var(--motion-feedback) var(--ease-standard),
    color var(--motion-feedback) var(--ease-standard),
    border-color var(--motion-feedback) var(--ease-standard);
  min-width: var(--tap-target);
  min-height: var(--tap-target);
}

.field-journal__chip:focus-visible,
.field-journal__collapse:focus-visible,
.field-journal__row-button:focus-visible {
  outline: 2px solid var(--color-accent-primary);
  outline-offset: 2px;
}

.field-journal__chip:hover {
  color: var(--color-ink);
  border-color: var(--color-ink-dim);
}

.field-journal__chip--active {
  background: var(--color-accent-primary);
  color: var(--color-on-accent);
  border-color: var(--color-accent-primary);
}

.field-journal__chip--tag {
  font-family: var(--font-mono);
}

.field-journal__list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  overflow-y: auto;
  min-height: 0;
}

.field-journal__row {
  border-radius: 2px;
}

.field-journal__row--active {
  background: color-mix(in oklch, var(--color-accent-primary) 15%, transparent);
}

.field-journal__row-button {
  width: 100%;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2);
  background: transparent;
  border: none;
  text-align: left;
  cursor: pointer;
  color: inherit;
  font: inherit;
  border-radius: 2px;
  min-height: 44px;
}

.field-journal__row-button:hover {
  background: var(--color-border);
}

.field-journal__dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex-shrink: 0;
  border: 1px solid var(--color-ink);
}

.field-journal__dot--planning {
  background: var(--color-accent-primary);
}

.field-journal__dot--active {
  background: var(--color-accent-info);
}

.field-journal__dot--past {
  background: var(--color-ink-dim);
}

.field-journal__row-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.field-journal__row-name {
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--color-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.field-journal__row-sub {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--color-ink-dim);
}

.field-journal__empty {
  padding: var(--space-4) var(--space-2);
  text-align: center;
  font-size: var(--text-sm);
  color: var(--color-ink-dim);
}
</style>
