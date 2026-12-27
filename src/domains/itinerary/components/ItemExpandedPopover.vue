<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { PersistedItem } from '../models/persisted'

interface BookingRef {
  id: string
  label: string
  type?: string
}

interface Props {
  item: PersistedItem
  anchor: HTMLElement | null
  bookings?: ReadonlyArray<BookingRef>
}

const props = withDefaults(defineProps<Props>(), {
  bookings: () => [] as ReadonlyArray<BookingRef>,
})

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'delete', id: string): void
  (e: 'move', id: string): void
  (e: 'schedule', id: string): void
  (e: 'editNotes', id: string): void
}>()

const popoverEl = ref<HTMLElement | null>(null)

const position = ref({ top: 0, left: 0, width: 320 })

const updatePosition = () => {
  const anchor = props.anchor
  if (!anchor) return
  const rect = anchor.getBoundingClientRect()
  const vw = window.innerWidth
  const width = Math.min(360, vw - 24)
  const left = Math.max(12, Math.min(vw - width - 12, rect.left))
  const top = rect.bottom + 8
  position.value = { top, left, width }
}

const handleKey = (event: KeyboardEvent) => {
  if (event.key === 'Escape') emit('close')
}

const handleClickOutside = (event: MouseEvent) => {
  const el = popoverEl.value
  if (!el) return
  if (el.contains(event.target as Node)) return
  if (props.anchor && props.anchor.contains(event.target as Node)) return
  emit('close')
}

onMounted(() => {
  updatePosition()
  window.addEventListener('resize', updatePosition)
  window.addEventListener('scroll', updatePosition, true)
  window.addEventListener('keydown', handleKey)
  window.addEventListener('mousedown', handleClickOutside)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', updatePosition)
  window.removeEventListener('scroll', updatePosition, true)
  window.removeEventListener('keydown', handleKey)
  window.removeEventListener('mousedown', handleClickOutside)
})

const coordLabel = computed(() => {
  const loc = props.item.location
  if (!loc) return null
  const lat = typeof loc.lat === 'number' ? loc.lat.toFixed(4) : null
  const lng = typeof loc.lng === 'number' ? loc.lng.toFixed(4) : null
  if (!lat || !lng) return null
  return `${lat}, ${lng}`
})

const placeLabel = computed(() => props.item.location?.name ?? null)
</script>

<template>
  <Teleport to="body">
    <div
      ref="popoverEl"
      class="item-popover"
      role="dialog"
      aria-modal="false"
      :aria-label="`Details for ${item.name}`"
      :style="{
        top: `${position.top}px`,
        left: `${position.left}px`,
        width: `${position.width}px`,
      }"
    >
      <div class="item-popover__head">
        <h3 class="item-popover__title">{{ item.name }}</h3>
        <button
          type="button"
          class="item-popover__close"
          aria-label="Close details"
          @click="emit('close')"
        >
          <FieldIcon name="close" />
        </button>
      </div>

      <dl class="item-popover__meta">
        <template v-if="placeLabel">
          <dt>Location</dt>
          <dd>{{ placeLabel }}</dd>
        </template>
        <template v-if="coordLabel">
          <dt>Coords</dt>
          <dd class="mono">{{ coordLabel }}</dd>
        </template>
        <template v-if="item.time_start">
          <dt>Time</dt>
          <dd class="mono">
            {{ item.time_start
            }}<template v-if="item.time_end"> → {{ item.time_end }}</template>
          </dd>
        </template>
      </dl>

      <section v-if="bookings.length" class="item-popover__section">
        <h4>Attached bookings</h4>
        <ul>
          <li v-for="b in bookings" :key="b.id">
            <span v-if="b.type" class="item-popover__booking-type">{{
              b.type
            }}</span>
            {{ b.label }}
          </li>
        </ul>
      </section>

      <section v-if="item.notes" class="item-popover__section">
        <h4>Notes</h4>
        <p class="item-popover__notes">{{ item.notes }}</p>
      </section>

      <footer class="item-popover__actions">
        <button
          type="button"
          class="btn btn--ghost"
          @click="emit('schedule', item.id)"
        >
          Reschedule
        </button>
        <button
          type="button"
          class="btn btn--ghost"
          @click="emit('move', item.id)"
        >
          Move day
        </button>
        <button
          type="button"
          class="btn btn--danger"
          @click="emit('delete', item.id)"
        >
          <FieldIcon name="delete" /> Delete
        </button>
      </footer>
    </div>
  </Teleport>
</template>

<style scoped>
.item-popover {
  position: fixed;
  z-index: 1200;
  background: var(--color-surface);
  color: var(--color-ink);
  border: 1px solid var(--color-rule);
  border-radius: var(--radius-modal);
  box-shadow: var(--shadow-lg);
  padding: 14px 16px 12px;
  font-family: var(--font-body);
  max-height: 70vh;
  overflow-y: auto;
}

.item-popover::before {
  content: '';
  position: absolute;
  top: -6px;
  left: 24px;
  width: 10px;
  height: 10px;
  background: var(--color-surface);
  border-top: 1px solid var(--color-rule);
  border-left: 1px solid var(--color-rule);
  transform: rotate(45deg);
}

.item-popover__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
}

.item-popover__title {
  font-family: var(--font-display);
  font-size: var(--text-lg);
  margin: 0;
}

.item-popover__close {
  border: 0;
  background: transparent;
  color: var(--color-ink-dim);
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
  padding: 0 4px;
}

.item-popover__close:hover {
  color: var(--color-ink);
}

.item-popover__meta {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 2px 12px;
  margin: 0 0 10px;
  font-size: var(--text-sm);
}

.item-popover__meta dt {
  color: var(--color-ink-dim);
  text-transform: uppercase;
  letter-spacing: 0.04em;
  font-size: var(--text-xs);
  padding-top: 2px;
}

.item-popover__meta dd {
  margin: 0;
  color: var(--color-ink);
}

.item-popover__meta .mono {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--color-pencil);
}

.item-popover__section {
  border-top: 1px dashed var(--color-rule);
  padding-top: 8px;
  margin-top: 8px;
}

.item-popover__section h4 {
  font-family: var(--font-display);
  font-size: var(--text-sm);
  margin: 0 0 4px;
  color: var(--color-ink-dim);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.item-popover__section ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: var(--text-sm);
}

.item-popover__booking-type {
  display: inline-block;
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--color-pencil);
  margin-right: 6px;
  text-transform: lowercase;
}

.item-popover__notes {
  margin: 0;
  font-size: var(--text-sm);
  line-height: 1.5;
  color: var(--color-ink);
}

.item-popover__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  justify-content: flex-end;
  border-top: 1px dashed var(--color-rule);
  padding-top: 10px;
  margin-top: 10px;
}

.btn {
  font-family: var(--font-body);
  font-size: var(--text-sm);
  padding: 6px 12px;
  border: 1px solid var(--color-rule);
  border-radius: var(--radius-stamp);
  background: var(--color-surface);
  color: var(--color-ink);
  cursor: pointer;
  min-height: var(--tap-target);
}

.btn--ghost:hover {
  border-color: var(--color-accent-primary);
  color: var(--color-accent-primary);
}

.btn--danger {
  color: var(--color-accent-danger);
  border-color: var(--color-accent-danger);
}

.btn--danger:hover {
  background: color-mix(
    in oklch,
    var(--color-accent-danger) 10%,
    var(--color-surface)
  );
}
</style>
