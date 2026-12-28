<script setup lang="ts">
import { plainReason } from '@/domains/trip-data/services/plain-error'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import {
  PaperBar,
  PaperButton,
  PaperNotices,
  PaperPage,
} from '@/shared/ui/paper'
import { computed, inject, nextTick, provide, ref } from 'vue'
import { RouterView, RouterLink, useRoute, useRouter } from 'vue-router'
import { useTabDirection } from '../composables/useTabDirection'
import { DB_KEY, TRIP_ACTIONS_KEY } from '@/domains/trip-data/injection-keys'
import type { DestinationChanges } from '@/domains/trip/destination-drafts'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { usePreferencesStore } from '@/shared/stores/preferences-store'
import { askToKeepTrips } from '@/shared/db/persistent-storage'
import { useActiveTrip } from '@/domains/today/composables/use-active-trip'
import PageNotice from '@/app/components/PageNotice.vue'
import { useAddStopStore } from '@/domains/today/stores/add-stop-store'
import { useTestDayStore } from '@/domains/today/stores/test-day-store'
import TestDay from '@/domains/today/components/TestDay.vue'
import RadialFab from '@/app/components/RadialFab.vue'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import NewTripModal from '@/domains/trip/components/NewTripModal.vue'

const route = useRoute()
const router = useRouter()
const { transitionName } = useTabDirection()
const db = inject(DB_KEY)
const prefs = usePreferencesStore()
const todayTab = useActiveTrip()
const addStop = useAddStopStore()
const testDay = useTestDayStore()

const isModalOpen = ref(false)
const createError = ref<string | null>(null)
const radialRef = ref<InstanceType<typeof RadialFab> | null>(null)
const importPage = { name: 'import' }
provide(TRIP_ACTIONS_KEY, { newTrip: openNewTrip, importPage })
let restoreFocus: (() => void) | undefined

function openNewTrip(opener?: EventTarget | null): void {
  radialRef.value?.close()
  restoreFocus = () => {
    if (opener instanceof HTMLElement && opener.isConnected)
      opener.focus({ preventScroll: true })
    else radialRef.value?.focus()
  }
  createError.value = null
  isModalOpen.value = true
}

const context = useTripContextStore()
/** The trip of the open page, when the person can change it. */
const ownTrip = computed(() => {
  const { trip, readOnly, days } = context
  const isPage = route.name === 'trip-detail' || route.name === 'booking-detail'
  return isPage &&
    !readOnly &&
    trip?.slug === route.params['slug'] &&
    days.length > 0
    ? trip
    : undefined
})

/** The address carries the wish, so it also survives the question of a booking form. */
async function addStopToPlan(slug: string): Promise<void> {
  const plan = { name: 'trip-detail', params: { slug } }
  if (route.name === 'trip-detail')
    await router.replace({ ...plan, query: { ...route.query, add: 'stop' } })
  else await router.push({ ...plan, query: { add: 'stop' } })
}

async function onAdd(
  choice: 'stop' | 'booking' | 'new' | 'import',
): Promise<void> {
  const slug = ownTrip.value?.slug
  if (choice === 'new') openNewTrip()
  else if (choice === 'import') await router.push(importPage)
  else if (slug && choice === 'stop') await addStopToPlan(slug)
  else if (slug)
    await router.push({
      name: 'booking-detail',
      params: { slug, bookingId: 'new' },
    })
}

function onModalClose(): void {
  createError.value = null
  isModalOpen.value = false
}

// Wait until the dialog releases the page. A successful save opens another page.
function onModalLeave(): void {
  if (restoreFocus) void nextTick(restoreFocus)
  restoreFocus = undefined
}

async function onModalSubmit(payload: {
  name: string
  start_date: string
  end_date: string
  destinations?: DestinationChanges
}): Promise<void> {
  if (!db) {
    createError.value = 'Storage is unavailable. Reload Tabiki.'
    return
  }

  const repo = new TripRepository(db)
  const id = crypto.randomUUID()
  createError.value = null

  try {
    const newTrip = {
      id,
      slug: id,
      format_version: '1.0',
      name: payload.name,
      start_date: payload.start_date,
      end_date: payload.end_date,
      home_currency: prefs.defaultHomeCurrency,
      status: 'planning',
      body: '',
      created_at: '',
      updated_at: '',
    } as const
    const { trip, createdDayNumbers } = await repo.createWithDays(
      newTrip,
      payload.destinations?.add,
    )

    void askToKeepTrips()
    restoreFocus = undefined
    isModalOpen.value = false
    await router.push({
      name: 'trip-detail',
      params: { slug: trip.slug },
      query:
        createdDayNumbers.length > 0
          ? { scaffolded: createdDayNumbers.join(',') }
          : undefined,
    })
  } catch (error) {
    createError.value = plainReason(
      error,
      'Tabiki could not create the trip. Try again.',
    )
  }
}
</script>

<template>
  <PaperPage class="app-shell" main-class="app-shell__content">
    <template #notice>
      <PaperNotices label="Notices">
        <TestDay />
        <slot name="notice" />
      </PaperNotices>
    </template>

    <!-- The new page comes at once, and only CSS moves it in. A transition that
           waits for the old page needs two animation frames. A busy phone can
           draw none for seconds, and the tap then seems to do nothing. -->
    <RouterView v-slot="{ Component }">
      <component
        :is="Component"
        :key="`${route.path}#${testDay.planVersion}`"
        :class="`page-${transitionName}`"
      />
    </RouterView>

    <template #navigation>
      <PaperNotices label="Updates and installation">
        <slot name="prompt" />
        <PageNotice />
      </PaperNotices>

      <PaperBar class="tab-bar" :class="{ 'tab-bar--today': todayTab }">
        <RouterLink
          v-if="todayTab"
          :to="{ name: 'today', params: { slug: todayTab } }"
          class="tab-item"
          aria-label="Today"
        >
          <FieldIcon name="clock" />
          <span>Today</span>
        </RouterLink>
        <RouterLink to="/" class="tab-item icon-trigger" aria-label="Trips">
          <FieldIcon name="compass" />
          <span>Trips</span>
        </RouterLink>

        <PaperButton
          v-if="route.name === 'today' && addStop.isPossible"
          class="add-stop tab-action"
          kind="quiet"
          aria-haspopup="dialog"
          aria-label="Add a stop"
          @click="addStop.isOpen = true"
        >
          <FieldIcon name="add" />
          <span>Add</span>
        </PaperButton>
        <RadialFab
          v-else
          ref="radialRef"
          :suppress-close="isModalOpen"
          :in-trip="ownTrip !== undefined"
          @choose="onAdd"
        />

        <RouterLink to="/settings" class="tab-item" aria-label="Settings">
          <FieldIcon name="settings" />
          <span>Settings</span>
        </RouterLink>
      </PaperBar>

      <NewTripModal
        :open="isModalOpen"
        :error-message="createError"
        @close="onModalClose"
        @after-leave="onModalLeave"
        @submit="onModalSubmit"
      />
    </template>
  </PaperPage>
</template>

<!-- Global: these classes sit on the roots of the pages, so they cannot be scoped. -->
<style>
.app-shell__content {
  position: relative;
}

/* The names of incoming tickets already scroll. Leave room for the answer below them. */
.paper-notices:has(.waiting-file__words) {
  max-block-size: var(--paper-notices-max);
}

.tab-bar .tab-action {
  place-self: center;
  flex-direction: column;
  gap: var(--paper-unit);
  padding-inline: 0;
  font: var(--paper-small);
  font-weight: 700;
}

.tab-bar .tab-action[data-kind='quiet'] {
  color: var(--paper-quiet);
}

.tab-bar:has(.radial-fab--open) > [aria-current='page']::before {
  inset-block-start: calc(-1 * var(--paper-unit));
}

.page-slide-left {
  animation: page-from-right var(--paper-turn) var(--paper-ease);
}

.page-slide-right {
  animation: page-from-left var(--paper-turn) var(--paper-ease);
}

@keyframes page-from-right {
  from {
    transform: translateX(var(--paper-section));
    opacity: 0;
  }
}

@keyframes page-from-left {
  from {
    transform: translateX(calc(-1 * var(--paper-section)));
    opacity: 0;
  }
}

@keyframes page-fade {
  from {
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .page-slide-left,
  .page-slide-right {
    animation: page-fade var(--paper-press) var(--paper-ease);
  }
}
</style>

<style scoped>
.app-shell {
  overflow: hidden;
}

/* All parts have one width while each word fits. The open action row spans all
   columns, and every tab keeps its place below it. */
.tab-bar {
  grid-template-columns: repeat(3, minmax(max-content, 1fr));
  z-index: 10;
}

.tab-bar--today {
  grid-template-columns: repeat(4, minmax(max-content, 1fr));
}

.tab-item {
  text-align: center;
  white-space: nowrap;
}
</style>
