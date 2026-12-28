<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { FollowedTripRepository } from '@/domains/sharing/repositories/FollowedTripRepository'
import { useMomentWords } from '@/domains/sharing/composables/use-moment-words'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { useNoTouch } from '@/shared/use-no-touch'
import { addDaysISO } from '@/domains/itinerary/utils/date-iso'
import { changeWords } from '../change-words'
import {
  planAfterSeen,
  planChanges,
  planOf,
  readSeenPlan,
  retrySeenPlan,
  saveSeenPlan,
} from '../seen-plan'
import type { Comparison, SeenStop } from '../seen-plan'
import type { TodayTrip } from '../timeline'

const props = defineProps<{
  db: ISqliteAdapter
  tripId: string
  trip: TodayTrip
  /** The date of today in the trip. */
  date: string
  now: Date
  phoneZone: string
}>()

const MOST_LINES = 3
/** On a phone of this height, "Open in Maps" stays in sight only with one line. */
const SMALL_PHONE_HEIGHT = 700
const firstLines = window.innerHeight > SMALL_PHONE_HEIGHT ? MOST_LINES : 1
const isOpen = ref(false)

const plan = computed(() => planOf(props.trip, props.phoneZone))
const seen = shallowRef(readSeenPlan(props.tripId) ?? plan.value)
function remember(next: readonly SeenStop[]): void {
  saveSeenPlan(props.tripId, next)
  seen.value = next
}
// The first look has nothing to compare with.
if (seen.value === plan.value) remember(plan.value)
watch(plan, () => retrySeenPlan(props.tripId))

const comparison = computed<Comparison>(() => ({
  seen: seen.value,
  plan: plan.value,
  bookingIds: new Set(
    (props.trip.bookings ?? [])
      .filter(({ status }) => status !== 'cancelled')
      .map(({ id }) => id),
  ),
  dates: [props.date, addDaysISO(props.date, 1)],
  now: props.now,
}))
const changes = computed(() =>
  planChanges(comparison.value).map((change) =>
    changeWords(change, props.date),
  ),
)
// A new version can come while a finger is on its way to a button.
const all = useNoTouch(() => changes.value)
const shown = computed(() =>
  isOpen.value ? all.value : all.value.slice(0, firstLines),
)
const more = computed(() => all.value.length - shown.value.length)

/** Only the lines on the page count as seen. */
function confirm(): void {
  const readIds = new Set(shown.value.map(({ id }) => id))
  remember(planAfterSeen(comparison.value, readIds))
  isOpen.value = false
}

const publishedAt = shallowRef<string | null>(null)
const momentOf = useMomentWords()
const title = computed(() => {
  if (!publishedAt.value) return 'The plan changed.'
  const moment = momentOf(publishedAt.value)
  return `The plan changed ${moment.includes(',') ? 'on' : 'at'} ${moment}.`
})
async function readMoment(): Promise<void> {
  const followed = await new FollowedTripRepository(props.db).find(props.tripId)
  publishedAt.value = followed?.publishedAt ?? null
}
watch(() => props.trip, readMoment, { immediate: true })
</script>

<template>
  <section
    v-if="all.length > 0"
    class="plan-changes"
    aria-label="Changes in the plan"
    aria-live="polite"
  >
    <div class="plan-changes__top">
      <small>{{ title }}</small>
      <button type="button" class="today-link" @click="confirm">Seen</button>
    </div>
    <p v-for="{ id, main, rest } in shown" :key="id">
      <strong>{{ main }}</strong
      >{{ rest }}
    </p>
    <button
      v-if="more > 0"
      type="button"
      class="today-link plan-changes__more"
      @click="isOpen = true"
    >
      and {{ more }} more {{ more === 1 ? 'change' : 'changes' }}
    </button>
  </section>
</template>

<style scoped>
.plan-changes {
  margin-block-end: var(--paper-gap);
  display: grid;
  gap: var(--paper-unit);
  padding-block-end: var(--paper-gap);
  border-block-end: var(--paper-line);
  overflow-wrap: anywhere;
}

.plan-changes__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--paper-gap);
}

.plan-changes .today-link {
  justify-content: end;
}

.plan-changes .plan-changes__more {
  justify-content: start;
}
</style>
