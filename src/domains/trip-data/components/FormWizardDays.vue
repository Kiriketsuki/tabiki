<template>
  <div class="space-y-4">
    <div v-if="days.length === 0" class="empty-state">
      No days added yet. Click "+ Add Day" to start building your itinerary.
    </div>

    <div v-for="(day, index) in days" :key="index" class="day-card">
      <!-- Day header -->
      <div class="day-header">
        <div class="day-badge">Day {{ index + 1 }}</div>
        <span v-if="dayDate(index)" class="day-date">{{
          formatDate(dayDate(index))
        }}</span>
        <button
          type="button"
          class="remove-day-btn"
          :aria-label="`Remove day ${index + 1}`"
          @click="emit('removeDay', index)"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 14 14"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M2 4h10M5 4V2.5a.5.5 0 0 1 .5-.5h3a.5.5 0 0 1 .5.5V4M5.5 6.5v4M8.5 6.5v4M3 4l.7 7a.5.5 0 0 0 .5.5h5.6a.5.5 0 0 0 .5-.5L11 4"
              stroke="currentColor"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>
      </div>

      <!-- Title input -->
      <div class="mt-2">
        <label :for="`day-title-${index}`" class="form-label">Title</label>
        <input
          :id="`day-title-${index}`"
          type="text"
          class="form-input"
          placeholder="e.g. Arrival & Shinjuku Exploration"
          :value="day.title"
          @input="
            emit('updateDay', index, {
              title: ($event.target as HTMLInputElement).value,
            })
          "
        />
      </div>

      <!-- Cities tag input -->
      <div class="mt-2">
        <label :for="`day-cities-${index}`" class="form-label">Cities</label>
        <div class="tag-input-container" @click="focusCityInput(index)">
          <span v-for="(city, ci) in day.cities" :key="ci" class="city-tag">
            {{ city }}
            <button
              type="button"
              class="city-tag-remove"
              :aria-label="`Remove ${city}`"
              @click.stop="removeCity(index, ci)"
            >
              ✕
            </button>
          </span>
          <input
            :id="`day-cities-${index}`"
            :ref="(el) => setCityInputRef(el as HTMLInputElement | null, index)"
            type="text"
            class="city-input"
            placeholder="Type city, press Enter"
            @keydown.enter.prevent="addCity(index, $event)"
            @keydown.backspace="handleCityBackspace(index, $event)"
          />
        </div>
      </div>
    </div>

    <button type="button" class="add-day-btn" @click="emit('addDay')">
      <span class="add-day-icon">+</span>
      Add Day
    </button>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'

interface DayForm {
  title: string
  cities: string[]
}

interface Props {
  days: DayForm[]
  startDate: string
}

const props = defineProps<Props>()
const emit = defineEmits<{
  addDay: []
  removeDay: [index: number]
  updateDay: [index: number, partial: { title?: string; cities?: string[] }]
}>()

const cityInputRefs = ref<Map<number, HTMLInputElement>>(new Map())

function setCityInputRef(el: HTMLInputElement | null, index: number): void {
  if (el) {
    cityInputRefs.value = new Map(cityInputRefs.value).set(index, el)
  }
}

function focusCityInput(index: number): void {
  cityInputRefs.value.get(index)?.focus()
}

function dayDate(index: number): string {
  if (!props.startDate) return ''
  const date = new Date(props.startDate)
  date.setUTCDate(date.getUTCDate() + index)
  return date.toISOString().split('T')[0]
}

function formatDate(dateStr: string): string {
  if (!dateStr) return ''
  const date = new Date(dateStr + 'T00:00:00Z')
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

function addCity(index: number, event: KeyboardEvent): void {
  const input = event.target as HTMLInputElement
  const value = input.value.trim()
  if (!value) return
  const day = props.days[index]
  if (!day || day.cities.includes(value)) {
    input.value = ''
    return
  }
  emit('updateDay', index, { cities: [...day.cities, value] })
  input.value = ''
}

function removeCity(dayIndex: number, cityIndex: number): void {
  const day = props.days[dayIndex]
  if (!day) return
  emit('updateDay', dayIndex, {
    cities: day.cities.filter((_, i) => i !== cityIndex),
  })
}

function handleCityBackspace(index: number, event: KeyboardEvent): void {
  const input = event.target as HTMLInputElement
  if (input.value !== '') return
  const day = props.days[index]
  if (!day || day.cities.length === 0) return
  emit('updateDay', index, { cities: day.cities.slice(0, -1) })
}
</script>

<style scoped>
.form-label {
  display: block;
  font-family: var(--font-body);
  font-size: var(--text-sm);
  color: var(--color-ink-dim);
  margin-bottom: var(--space-1);
  font-weight: 500;
}

.form-input {
  width: 100%;
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-paper);
  padding: var(--space-2) var(--space-3);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  color: var(--color-ink);
  outline: none;
  transition:
    border-color 0.15s,
    box-shadow 0.15s;
}

.form-input:focus {
  border-color: var(--color-accent-primary);
  box-shadow: 0 0 0 3px
    color-mix(in oklch, var(--color-accent-primary) 18%, transparent);
}

.day-card {
  background: var(--color-surface);
  box-shadow: var(--shadow-sm);
  border-radius: var(--radius-card);
  padding: var(--space-4);
  margin-bottom: var(--space-3);
  border: 1px solid var(--color-border);
}

.day-header {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.day-badge {
  background: var(--color-accent-primary);
  color: white;
  font-family: var(--font-body);
  font-size: var(--text-xs);
  font-weight: 600;
  padding: 2px var(--space-2);
  border-radius: var(--radius-pill);
  white-space: nowrap;
}

.day-date {
  font-family: var(--font-body);
  font-size: var(--text-xs);
  color: var(--color-ink-dim);
  flex: 1;
}

.remove-day-btn {
  margin-left: auto;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  border-radius: var(--radius-stamp);
  background: transparent;
  color: var(--color-ink-dim);
  cursor: pointer;
  transition:
    color 0.15s,
    background 0.15s;
}

.remove-day-btn:hover {
  color: var(--color-accent-danger);
  background: color-mix(in oklch, var(--color-accent-danger) 10%, transparent);
}

.tag-input-container {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  align-items: center;
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-paper);
  padding: var(--space-1) var(--space-2);
  cursor: text;
  min-height: 38px;
  transition:
    border-color 0.15s,
    box-shadow 0.15s;
}

.tag-input-container:focus-within {
  border-color: var(--color-accent-primary);
  box-shadow: 0 0 0 3px
    color-mix(in oklch, var(--color-accent-primary) 18%, transparent);
}

.city-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: color-mix(in oklch, var(--color-accent-primary) 15%, transparent);
  color: var(--color-accent-primary);
  font-family: var(--font-body);
  font-size: var(--text-xs);
  font-weight: 500;
  padding: 2px var(--space-2);
  border-radius: var(--radius-pill);
  white-space: nowrap;
}

.city-tag-remove {
  background: transparent;
  border: none;
  color: inherit;
  font-size: 10px;
  cursor: pointer;
  padding: 0;
  line-height: 1;
  opacity: 0.7;
  transition: opacity 0.1s;
}

.city-tag-remove:hover {
  opacity: 1;
}

.city-input {
  flex: 1;
  min-width: 120px;
  border: none;
  outline: none;
  background: transparent;
  font-family: var(--font-body);
  font-size: var(--text-sm);
  color: var(--color-ink);
  padding: 2px var(--space-1);
}

.city-input::placeholder {
  color: var(--color-ink-dim);
  opacity: 0.6;
}

.empty-state {
  font-family: var(--font-body);
  font-size: var(--text-sm);
  color: var(--color-ink-dim);
  font-style: italic;
  text-align: center;
  padding: var(--space-6) 0;
}

.add-day-btn {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  width: 100%;
  padding: var(--space-3);
  background: transparent;
  border: 1.5px dashed var(--color-rule);
  border-radius: var(--radius-card);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  color: var(--color-ink-dim);
  cursor: pointer;
  justify-content: center;
  transition:
    border-color 0.15s,
    color 0.15s,
    background 0.15s;
}

.add-day-btn:hover {
  border-color: var(--color-accent-primary);
  color: var(--color-accent-primary);
  background: color-mix(in oklch, var(--color-accent-primary) 6%, transparent);
}

.add-day-icon {
  font-size: var(--text-lg);
  line-height: 1;
}
</style>
