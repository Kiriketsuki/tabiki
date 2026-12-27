<script setup lang="ts">
import { ref, computed } from 'vue'
import type {
  TripFolder,
  ValidationResult,
  ValidationIssue,
} from '@/lib/trkip-format'
import ValidationBanner from './ValidationBanner.vue'
import DayTimelineCard from './DayTimelineCard.vue'
import DayTimelineExpanded from './DayTimelineExpanded.vue'

interface Props {
  folder: TripFolder | null
  validation: ValidationResult | null
  parseErrors?: Array<{ file: string; error: string }>
}

const props = defineProps<Props>()

const expandedIndex = ref<number | null>(null)

function toggleDay(index: number) {
  expandedIndex.value = expandedIndex.value === index ? null : index
}

// Merge parse errors into ValidationIssues for the banner
const bannerErrors = computed<readonly ValidationIssue[]>(() => {
  const validationErrors: readonly ValidationIssue[] =
    props.validation?.errors ?? []
  const parseIssues: ValidationIssue[] = (props.parseErrors ?? []).map((e) => ({
    code: 'PARSE_ERROR',
    message: e.error,
    severity: 'error' as const,
    file: e.file,
  }))
  return [...validationErrors, ...parseIssues]
})

const bannerWarnings = computed<readonly ValidationIssue[]>(
  () => props.validation?.warnings ?? [],
)

// Collect item IDs with warnings for each day
const warningItemIds = computed<Set<string>>(() => {
  const ids = new Set<string>()
  for (const issue of bannerWarnings.value) {
    if (issue.field) ids.add(issue.field)
  }
  return ids
})

const dateRange = computed(() => {
  const trip = props.folder?.trip
  if (!trip) return null
  return `${trip.start_date} – ${trip.end_date}`
})

const destinations = computed(
  () => props.folder?.trip.destinations.map((d) => d.name) ?? [],
)
</script>

<template>
  <div class="flex flex-col gap-[var(--space-4)]">
    <!-- Validation Banner -->
    <ValidationBanner :errors="bannerErrors" :warnings="bannerWarnings" />

    <!-- Empty state -->
    <div
      v-if="!folder"
      class="rounded-[var(--radius-paper)] border border-dashed border-[var(--color-border)] p-[var(--space-8)] text-center text-[length:var(--text-sm)] text-[var(--color-ink-dim)]"
      :style="{ fontFamily: 'var(--font-body)' }"
    >
      Nothing to show yet
    </div>

    <!-- Trip content -->
    <template v-else>
      <!-- Trip header -->
      <div class="flex flex-col gap-[var(--space-2)]">
        <h2
          class="text-[length:var(--text-2xl)] text-[var(--color-ink)]"
          :style="{ fontFamily: 'var(--font-display)' }"
        >
          {{ folder.trip.name }}
        </h2>
        <div
          class="text-[length:var(--text-sm)] text-[var(--color-ink-dim)]"
          :style="{ fontFamily: 'var(--font-body)' }"
        >
          {{ dateRange }}
        </div>
        <div
          v-if="destinations.length > 0"
          class="flex flex-wrap gap-[var(--space-2)]"
        >
          <span
            v-for="dest in destinations"
            :key="dest"
            class="rounded-[var(--radius-full)] bg-[color-mix(in_oklch,var(--color-accent-decorative)_12%,transparent)] px-[var(--space-2)] py-px text-[length:var(--text-xs)] text-[var(--color-accent-decorative)]"
            :style="{ fontFamily: 'var(--font-body)' }"
          >
            {{ dest }}
          </span>
        </div>
      </div>

      <!-- Day list (accordion) -->
      <div class="flex flex-col gap-[var(--space-2)]">
        <template v-for="(day, index) in folder.days" :key="day.date ?? index">
          <DayTimelineExpanded
            v-if="expandedIndex === index"
            :day="day"
            :warning-item-ids="[...warningItemIds]"
            @collapse="toggleDay(index)"
          />
          <DayTimelineCard
            v-else
            :day="day"
            :has-warnings="
              day.items.some((item) => warningItemIds.has(item.id))
            "
            @expand="toggleDay(index)"
          />
        </template>
      </div>
    </template>
  </div>
</template>
