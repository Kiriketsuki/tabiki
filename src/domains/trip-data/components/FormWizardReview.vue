<template>
  <div class="review-container">
    <!-- Trip header -->
    <div class="trip-header">
      <div class="trip-header-top">
        <h2 class="trip-name">{{ tripData.name || 'Untitled Trip' }}</h2>
        <span
          class="status-badge"
          :class="`status-badge--${tripData.status}`"
          >{{ tripData.status }}</span
        >
      </div>
      <p class="trip-slug">{{ tripData.slug }}</p>

      <div class="trip-meta">
        <div v-if="tripData.start_date" class="meta-item">
          <span class="meta-label">Dates</span>
          <span class="meta-value"
            >{{ formatDate(tripData.start_date) }} –
            {{ formatDate(tripData.end_date) }}</span
          >
        </div>
        <div class="meta-item">
          <span class="meta-label">Currency</span>
          <span class="meta-value">{{ tripData.home_currency }}</span>
        </div>
      </div>

      <!-- Destinations -->
      <div v-if="tripData.destinations.length > 0" class="destinations-row">
        <span
          v-for="(dest, i) in tripData.destinations"
          :key="i"
          class="dest-tag"
        >
          {{ dest.name
          }}<template v-if="dest.country">, {{ dest.country }}</template>
        </span>
      </div>
    </div>

    <!-- Stats bar -->
    <div class="stats-bar">
      <div class="stat">
        <span class="stat-value">{{ days.length }}</span>
        <span class="stat-label">{{ days.length === 1 ? 'day' : 'days' }}</span>
      </div>
      <div class="stat-divider" />
      <div class="stat">
        <span class="stat-value">{{ totalItems }}</span>
        <span class="stat-label">{{
          totalItems === 1 ? 'item' : 'items'
        }}</span>
      </div>
      <div class="stat-divider" />
      <div class="stat">
        <span class="stat-value">{{ tripData.destinations.length }}</span>
        <span class="stat-label">{{
          tripData.destinations.length === 1 ? 'destination' : 'destinations'
        }}</span>
      </div>
    </div>

    <!-- Day sections -->
    <div v-if="days.length === 0" class="empty-days">
      <FieldIcon name="empty" /> No days added. Go back to add days and items.
    </div>

    <div v-for="(day, dayIndex) in days" :key="dayIndex" class="review-day">
      <div class="review-day-header">
        <span class="day-badge">Day {{ dayIndex + 1 }}</span>
        <span class="review-day-title">{{
          day.title || `Day ${dayIndex + 1}`
        }}</span>
        <div class="review-day-meta">
          <span v-for="city in day.cities" :key="city" class="city-chip">{{
            city
          }}</span>
          <span class="item-count-chip"
            >{{ day.items.length }} item{{
              day.items.length !== 1 ? 's' : ''
            }}</span
          >
        </div>
      </div>

      <div v-if="day.items.length === 0" class="no-items">
        <FieldIcon name="empty" /> No items.
      </div>

      <div v-else class="review-items">
        <div v-for="item in day.items" :key="item.id" class="review-item">
          <span class="item-type-dot" :class="`item-type-dot--${item.type}`" />
          <span class="review-item-name">{{ item.name }}</span>
          <span v-if="item.time_start" class="review-item-time"
            >{{ item.time_start
            }}<template v-if="item.time_end">
              – {{ item.time_end }}</template
            ></span
          >
          <span v-if="item.cost" class="review-item-cost"
            >{{ item.cost.currency }} {{ item.cost.amount }}</span
          >
          <span v-if="item.booked" class="booked-chip">Booked</span>
          <span class="review-item-type"
            ><FieldIcon :name="item.type" /> {{ item.type }}</span
          >
        </div>
      </div>
    </div>

    <!-- Import button -->
    <div class="import-action">
      <p class="import-hint">
        Review your trip above. Once you import, it will be processed and
        available in the preview.
      </p>
      <button type="button" class="import-btn" @click="emit('import')">
        <FieldIcon name="upload" /> Import Trip
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { computed } from 'vue'
import type { TripFormData, FormDay } from '../composables/use-form-builder'

interface Props {
  tripData: TripFormData
  days: FormDay[]
}

const props = defineProps<Props>()
const emit = defineEmits<{
  import: []
}>()

const totalItems = computed(() =>
  props.days.reduce((sum, day) => sum + day.items.length, 0),
)

function formatDate(dateStr: string): string {
  if (!dateStr) return '—'
  const date = new Date(dateStr + 'T00:00:00Z')
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
}
</script>

<style scoped>
.review-container {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.trip-header {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  padding: var(--space-4) var(--space-5);
}

.trip-header-top {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-bottom: var(--space-1);
}

.trip-name {
  font-family: var(--font-display);
  font-size: var(--text-xl);
  color: var(--color-ink);
  font-weight: 700;
  margin: 0;
  flex: 1;
}

.status-badge {
  font-family: var(--font-body);
  font-size: var(--text-xs);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  padding: 2px var(--space-2);
  border-radius: var(--radius-pill);
}

.status-badge--planning {
  background: color-mix(in oklch, var(--color-accent-info) 15%, transparent);
  color: var(--color-accent-info);
}
.status-badge--active {
  background: color-mix(in oklch, var(--color-accent-success) 15%, transparent);
  color: var(--color-accent-success);
}
.status-badge--completed {
  background: var(--color-border);
  color: var(--color-ink-dim);
}

.trip-slug {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--color-ink-dim);
  margin: 0 0 var(--space-3);
}

.trip-meta {
  display: flex;
  gap: var(--space-5);
  flex-wrap: wrap;
  margin-bottom: var(--space-3);
}

.meta-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.meta-label {
  font-family: var(--font-body);
  font-size: var(--text-xs);
  color: var(--color-ink-dim);
  text-transform: uppercase;
  letter-spacing: 0.04em;
  font-weight: 600;
}

.meta-value {
  font-family: var(--font-body);
  font-size: var(--text-sm);
  color: var(--color-ink);
}

.destinations-row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}

.dest-tag {
  font-family: var(--font-body);
  font-size: var(--text-xs);
  background: color-mix(
    in oklch,
    var(--color-accent-decorative) 12%,
    transparent
  );
  color: var(--color-accent-decorative);
  padding: 2px var(--space-2);
  border-radius: var(--radius-pill);
  font-weight: 500;
}

.stats-bar {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  padding: var(--space-3) var(--space-4);
}

.stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}

.stat-value {
  font-family: var(--font-display);
  font-size: var(--text-xl);
  color: var(--color-accent-primary);
  font-weight: 700;
  line-height: 1;
}

.stat-label {
  font-family: var(--font-body);
  font-size: var(--text-xs);
  color: var(--color-ink-dim);
}

.stat-divider {
  width: 1px;
  height: 32px;
  background: var(--color-border);
  flex-shrink: 0;
}

.empty-days {
  font-family: var(--font-body);
  font-size: var(--text-sm);
  color: var(--color-ink-dim);
  font-style: italic;
  text-align: center;
  padding: var(--space-4) 0;
}

.review-day {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  overflow: hidden;
}

.review-day-header {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-4);
  background: var(--color-bg);
  border-bottom: 1px solid var(--color-border);
  flex-wrap: wrap;
}

.day-badge {
  background: var(--color-accent-primary);
  color: var(--color-on-accent);
  font-family: var(--font-body);
  font-size: var(--text-xs);
  font-weight: 600;
  padding: 2px var(--space-2);
  border-radius: var(--radius-pill);
  white-space: nowrap;
  flex-shrink: 0;
}

.review-day-title {
  font-family: var(--font-body);
  font-size: var(--text-sm);
  color: var(--color-ink);
  font-weight: 600;
  flex: 1;
}

.review-day-meta {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  align-items: center;
}

.city-chip {
  font-family: var(--font-body);
  font-size: var(--text-xs);
  background: color-mix(in oklch, var(--color-accent-primary) 12%, transparent);
  color: var(--color-accent-primary);
  padding: 1px var(--space-2);
  border-radius: var(--radius-pill);
}

.item-count-chip {
  font-family: var(--font-body);
  font-size: var(--text-xs);
  color: var(--color-ink-dim);
}

.no-items {
  font-family: var(--font-body);
  font-size: var(--text-xs);
  color: var(--color-ink-dim);
  font-style: italic;
  padding: var(--space-3) var(--space-4);
}

.review-items {
  padding: var(--space-2) 0;
}

.review-item {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-4);
  flex-wrap: wrap;
}

.review-item + .review-item {
  border-top: 1px solid var(--color-border);
}

.item-type-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
  background: var(--color-border);
}

.item-type-dot--activity {
  background: var(--color-accent-primary);
}
.item-type-dot--meal {
  background: var(--color-accent-decorative);
}
.item-type-dot--transport {
  background: var(--color-accent-info);
}
.item-type-dot--stay {
  background: var(--color-accent-success);
}
.item-type-dot--shopping {
  background: var(--color-accent-danger);
}
.item-type-dot--rest {
  background: var(--color-ink-dim);
}

.review-item-name {
  font-family: var(--font-body);
  font-size: var(--text-sm);
  color: var(--color-ink);
  font-weight: 500;
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.review-item-time {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--color-ink-dim);
  white-space: nowrap;
}

.review-item-cost {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--color-ink-dim);
  white-space: nowrap;
}

.booked-chip {
  font-family: var(--font-body);
  font-size: 10px;
  font-weight: 600;
  text-transform: uppercase;
  background: color-mix(in oklch, var(--color-accent-success) 15%, transparent);
  color: var(--color-accent-success);
  padding: 1px var(--space-2);
  border-radius: var(--radius-pill);
  white-space: nowrap;
}

.review-item-type {
  font-family: var(--font-body);
  font-size: var(--text-xs);
  color: var(--color-ink-dim);
  white-space: nowrap;
}

.import-action {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-4);
  border-top: 1px solid var(--color-border);
  margin-top: var(--space-2);
  text-align: center;
}

.import-hint {
  font-family: var(--font-body);
  font-size: var(--text-sm);
  color: var(--color-ink-dim);
  margin: 0;
  max-width: 400px;
}

.import-btn {
  background: var(--color-accent-primary);
  color: var(--color-on-accent);
  border: none;
  border-radius: var(--radius-stamp);
  padding: var(--space-3) var(--space-8);
  font-family: var(--font-body);
  font-size: var(--text-base);
  font-weight: 600;
  cursor: pointer;
  transition:
    opacity var(--motion-feedback),
    transform var(--motion-feedback);
}

.import-btn:hover {
  opacity: 0.92;
  transform: translateY(-1px);
}

.import-btn:active {
  transform: translateY(0);
}
</style>
