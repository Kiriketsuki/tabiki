<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { PersistedItem } from '../models/persisted'

type InlinePatch = {
  name?: string
  time_start?: string
  duration?: number
  category?: string
  notes?: string
}

interface Props {
  item: PersistedItem
  categoryOptions?: ReadonlyArray<string>
  compact?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  categoryOptions: () =>
    ['transport', 'lodging', 'activity', 'food', 'outdoor'] as const,
  compact: false,
})

const emit = defineEmits<{
  (e: 'update', patch: InlinePatch): void
  (e: 'escalate', id: string): void
  (e: 'close'): void
}>()

const draft = ref({
  name: props.item.name ?? '',
  time_start: props.item.time_start ?? '',
  duration: props.item.duration ?? 0,
  category: props.item.category ?? '',
  notes: props.item.notes ?? '',
})

watch(
  () => props.item.id,
  () => {
    draft.value = {
      name: props.item.name ?? '',
      time_start: props.item.time_start ?? '',
      duration: props.item.duration ?? 0,
      category: props.item.category ?? '',
      notes: props.item.notes ?? '',
    }
  },
)

const durationHours = computed(() => {
  const mins = draft.value.duration
  if (!mins) return ''
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return h > 0 ? `${h}h${m ? ` ${m}m` : ''}` : `${m}m`
})

const commit = (patch: InlinePatch) => emit('update', patch)

const onName = (event: Event) => {
  const value = (event.target as HTMLInputElement).value
  draft.value.name = value
  commit({ name: value })
}

const onTime = (event: Event) => {
  const value = (event.target as HTMLInputElement).value
  draft.value.time_start = value
  commit({ time_start: value })
}

const onDuration = (event: Event) => {
  const raw = (event.target as HTMLInputElement).value
  const mins = Number(raw)
  if (Number.isNaN(mins)) return
  draft.value.duration = mins
  commit({ duration: mins })
}

const onCategory = (value: string) => {
  draft.value.category = value
  commit({ category: value })
}

const onNotes = (event: Event) => {
  const value = (event.target as HTMLTextAreaElement).value
  draft.value.notes = value
  commit({ notes: value })
}
</script>

<template>
  <div
    class="inline-editor"
    :class="{ 'inline-editor--compact': compact }"
    role="group"
  >
    <div class="inline-editor__row">
      <input
        class="inline-editor__title"
        type="text"
        :value="draft.name"
        placeholder="Untitled item"
        aria-label="Item title"
        @input="onName"
      />
      <button
        type="button"
        class="inline-editor__chevron"
        aria-label="Expand item details"
        @click="emit('escalate', item.id)"
      >
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
          <path
            d="M3 5 L7 9 L11 5"
            fill="none"
            stroke="currentColor"
            stroke-width="1.4"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>
    </div>

    <div class="inline-editor__grid">
      <label class="inline-editor__field">
        <span class="inline-editor__label">Start</span>
        <input
          type="time"
          :value="draft.time_start"
          class="inline-editor__input inline-editor__input--mono"
          @input="onTime"
        />
      </label>

      <label class="inline-editor__field">
        <span class="inline-editor__label">Duration</span>
        <input
          type="number"
          min="0"
          step="5"
          :value="draft.duration || ''"
          class="inline-editor__input inline-editor__input--mono"
          :aria-description="durationHours"
          placeholder="min"
          @input="onDuration"
        />
      </label>

      <div class="inline-editor__field inline-editor__field--wide">
        <span class="inline-editor__label">Category</span>
        <div
          class="inline-editor__chips"
          role="radiogroup"
          aria-label="Category"
        >
          <button
            v-for="opt in categoryOptions"
            :key="opt"
            type="button"
            role="radio"
            :aria-checked="draft.category === opt"
            class="inline-editor__chip"
            :class="{ 'inline-editor__chip--active': draft.category === opt }"
            @click="onCategory(opt)"
          >
            {{ opt }}
          </button>
        </div>
      </div>
    </div>

    <label class="inline-editor__field inline-editor__field--wide">
      <span class="inline-editor__label">Notes</span>
      <textarea
        rows="2"
        :value="draft.notes"
        class="inline-editor__input inline-editor__input--textarea"
        placeholder="Brief notes — pin, parking, who you're meeting…"
        @input="onNotes"
      />
    </label>
  </div>
</template>

<style scoped>
.inline-editor {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px 14px;
  background: var(--color-surface);
  border: 1px solid var(--color-rule);
  border-radius: var(--radius-paper);
  box-shadow: var(--shadow-sm);
  color: var(--color-ink);
  font-family: var(--font-body);
}

.inline-editor--compact {
  padding: 8px 10px;
  gap: 8px;
}

.inline-editor__row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.inline-editor__title {
  flex: 1 1 auto;
  font-family: var(--font-display);
  font-size: var(--text-lg);
  background: transparent;
  border: 0;
  border-bottom: 1px dashed var(--color-rule);
  padding: 2px 0 4px;
  color: var(--color-ink);
  outline: none;
}

.inline-editor__title:focus-visible {
  border-bottom-color: var(--color-accent-primary);
  border-bottom-style: solid;
}

.inline-editor__chevron {
  width: 32px;
  height: 32px;
  border: 1px solid var(--color-rule);
  border-radius: 50%;
  background: var(--color-surface);
  color: var(--color-ink-dim);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition:
    color 120ms ease,
    border-color 120ms ease;
}

.inline-editor__chevron:hover,
.inline-editor__chevron:focus-visible {
  color: var(--color-accent-primary);
  border-color: var(--color-accent-primary);
  outline: none;
}

.inline-editor__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 12px;
}

.inline-editor__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.inline-editor__field--wide {
  grid-column: 1 / -1;
}

.inline-editor__label {
  font-size: var(--text-xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-ink-dim);
  font-family: var(--font-body);
}

.inline-editor__input {
  font-family: var(--font-body);
  font-size: var(--text-sm);
  color: var(--color-ink);
  background: var(--color-surface);
  border: 1px solid var(--color-rule);
  border-radius: var(--radius-paper);
  padding: 6px 8px;
  outline: none;
}

.inline-editor__input:focus-visible {
  border-color: var(--color-accent-primary);
  box-shadow: 0 0 0 2px
    color-mix(in oklch, var(--color-accent-primary) 25%, transparent);
}

.inline-editor__input--mono {
  font-family: var(--font-mono);
}

.inline-editor__input--textarea {
  resize: vertical;
  min-height: 40px;
}

.inline-editor__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.inline-editor__chip {
  font-family: var(--font-body);
  font-size: var(--text-xs);
  padding: 4px 10px;
  border: 1px solid var(--color-rule);
  background: var(--color-surface);
  color: var(--color-ink-dim);
  border-radius: var(--radius-stamp);
  cursor: pointer;
  text-transform: capitalize;
  transition:
    color 120ms ease,
    border-color 120ms ease,
    background 120ms ease;
}

.inline-editor__chip:hover {
  color: var(--color-ink);
  border-color: var(--color-ink-dim);
}

.inline-editor__chip--active {
  color: var(--color-accent-primary);
  border-color: var(--color-accent-primary);
  background: color-mix(
    in oklch,
    var(--color-accent-primary) 8%,
    var(--color-surface)
  );
}
</style>
