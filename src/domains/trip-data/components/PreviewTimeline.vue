<script setup lang="ts">
import { ref, computed } from 'vue'
import type {
  TripFolder,
  ValidationResult,
  ValidationIssue,
} from '@/lib/trkip-format'
import { tripDatesWords } from '@/shared/date-words'
import ValidationBanner from './ValidationBanner.vue'
import DayTimelineCard from './DayTimelineCard.vue'
import DayTimelineExpanded from './DayTimelineExpanded.vue'
import { PaperTag } from '@/shared/ui/paper'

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
  return tripDatesWords(trip.start_date, trip.end_date)
})

const destinations = computed(
  () => props.folder?.trip.destinations.map((d) => d.name) ?? [],
)
</script>

<template>
  <div class="import-check">
    <ValidationBanner :errors="bannerErrors" :warnings="bannerWarnings" />

    <p v-if="!folder">Nothing to show yet</p>

    <template v-else>
      <header>
        <h2 class="tabiki-hand">
          <bdi dir="auto">{{ folder.trip.name }}</bdi>
        </h2>
        <p>{{ dateRange }}</p>
        <p v-if="destinations.length > 0" class="import-check__places">
          <PaperTag v-for="dest in destinations" :key="dest">{{
            dest
          }}</PaperTag>
        </p>
      </header>

      <div class="paper-index paper-index--days">
        <template v-for="(day, index) in folder.days" :key="day.date ?? index">
          <DayTimelineCard
            :day="day"
            :is-open="expandedIndex === index"
            :has-warnings="
              day.items.some((item) => warningItemIds.has(item.id))
            "
            @toggle="toggleDay(index)"
          />
          <DayTimelineExpanded
            v-if="expandedIndex === index"
            :day="day"
            :warning-item-ids="[...warningItemIds]"
          />
        </template>
      </div>
    </template>
  </div>
</template>

<style scoped>
.import-check {
  display: grid;
  gap: var(--paper-margin);
  min-inline-size: 0;
}

.import-check header {
  padding-block-start: var(--paper-margin);
  border-block-start: var(--paper-fold);
}

.import-check h2 {
  color: inherit;
  font-size: var(--text-3xl);
  overflow-wrap: anywhere;
}

.import-check__places {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--paper-margin);
}
</style>
