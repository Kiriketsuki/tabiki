<script setup lang="ts">
import { inject, ref } from 'vue'
import { RouterView, RouterLink, useRoute, useRouter } from 'vue-router'
import { useTabDirection } from '../composables/useTabDirection'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { DayRepository } from '@/domains/trip/repositories/DayRepository'
import { scaffoldDays } from '@/domains/itinerary/services/scaffoldDays'
import { usePreferencesStore } from '@/shared/stores/preferences-store'
import { logger } from '@/shared/logger'
import RadialFab from '@/app/components/RadialFab.vue'
import NewTripModal from '@/domains/trip/components/NewTripModal.vue'

const route = useRoute()
const router = useRouter()
const { transitionName } = useTabDirection()
const db = inject(DB_KEY)
const prefs = usePreferencesStore()

const isModalOpen = ref(false)
const createError = ref<string | null>(null)
const radialRef = ref<InstanceType<typeof RadialFab> | null>(null)

function onRadialNew(): void {
  radialRef.value?.close()
  createError.value = null
  isModalOpen.value = true
}

async function onRadialImport(): Promise<void> {
  radialRef.value?.close()
  await router.push({ name: 'import' })
}

function onModalClose(): void {
  createError.value = null
  isModalOpen.value = false
}

async function onModalSubmit(payload: {
  name: string
  start_date: string
  end_date: string
}): Promise<void> {
  if (!db) {
    createError.value = 'Storage is unavailable. Please reload and try again.'
    return
  }

  const repo = new TripRepository(db)
  const dayRepository = new DayRepository(db)
  const id = crypto.randomUUID()
  createError.value = null

  try {
    const trip = await repo.create({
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
    })

    let createdDayNumbers: readonly number[] = []
    try {
      const scaffoldResult = await scaffoldDays(
        {
          tripId: trip.id,
          startDate: trip.start_date,
          endDate: trip.end_date,
        },
        dayRepository,
      )
      createdDayNumbers = scaffoldResult.createdDayNumbers
    } catch (error) {
      logger.error('[trip-create] day scaffold failed', error)
    }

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
    createError.value = 'Could not create that trip. Please try again.'
    logger.error('[trip-create] create failed', error)
  }
}
</script>

<template>
  <div class="app-shell">
    <main class="app-shell__content">
      <RouterView v-slot="{ Component }">
        <Transition :name="transitionName" mode="out-in">
          <component :is="Component" :key="route.path" />
        </Transition>
      </RouterView>
    </main>

    <!-- Bottom tab bar: always visible, full-width, every viewport -->
    <nav class="tab-bar" aria-label="Main navigation">
      <div class="tab-bar__group">
        <RouterLink
          to="/"
          class="tab-item"
          :class="{ 'tab-item--active': route.name === 'trips' }"
          aria-label="Trips"
        >
          <span class="tab-item__icon">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="10" />
              <path d="m16.24 7.76-2.12 6.36-6.36 2.12 2.12-6.36z" />
            </svg>
          </span>
          <span class="tab-item__label">Trips</span>
        </RouterLink>
      </div>

      <div class="tab-bar__fab-slot">
        <RadialFab
          ref="radialRef"
          :suppress-close="isModalOpen"
          @new="onRadialNew"
          @import="onRadialImport"
        />
      </div>

      <div class="tab-bar__group">
        <RouterLink
          to="/settings"
          class="tab-item"
          :class="{ 'tab-item--active': route.name === 'settings' }"
          aria-label="Settings"
        >
          <span class="tab-item__icon">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path
                d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"
              />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </span>
          <span class="tab-item__label">Settings</span>
        </RouterLink>
      </div>
    </nav>

    <NewTripModal
      :open="isModalOpen"
      :error-message="createError"
      @close="onModalClose"
      @submit="onModalSubmit"
    />
  </div>
</template>

<!-- Global: transition classes applied to child component roots (cannot be scoped) -->
<style>
.slide-left-enter-active,
.slide-left-leave-active,
.slide-right-enter-active,
.slide-right-leave-active {
  transition:
    transform 220ms cubic-bezier(0.4, 0, 0.2, 1),
    opacity 220ms ease;
}

.slide-left-enter-from {
  transform: translateX(28px);
  opacity: 0;
}
.slide-left-leave-to {
  transform: translateX(-28px);
  opacity: 0;
}
.slide-right-enter-from {
  transform: translateX(-28px);
  opacity: 0;
}
.slide-right-leave-to {
  transform: translateX(28px);
  opacity: 0;
}

.none-enter-active,
.none-leave-active {
  transition: none;
}

@media (prefers-reduced-motion: reduce) {
  .slide-left-enter-active,
  .slide-left-leave-active,
  .slide-right-enter-active,
  .slide-right-leave-active {
    transition: opacity 150ms ease;
    transform: none !important;
  }
}
</style>

<style scoped>
.app-shell {
  height: 100dvh;
  display: flex;
  flex-direction: column;
  color: var(--color-ink);
  font-family: var(--font-body);
  overflow: hidden;
}

.app-shell__content {
  flex: 1;
  overflow: auto;
  position: relative;
  min-height: 0;
}

/* Bottom tab bar — always visible, full width, every viewport */
.tab-bar {
  flex: 0 0 auto;
  display: grid;
  grid-template-columns: 1fr 72px 1fr;
  background: var(--color-surface);
  border-top: 1px solid var(--color-border);
  box-shadow: var(--shadow-sm);
  padding-bottom: env(safe-area-inset-bottom);
  overflow: visible;
  position: relative;
  z-index: 10;
}

.tab-bar__group {
  display: flex;
}

.tab-item {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  padding: 10px 4px;
  text-decoration: none;
  color: var(--color-ink-dim);
  transition: color 150ms ease;
  min-height: 60px;
  -webkit-tap-highlight-color: transparent;
}

.tab-item--active {
  color: var(--color-accent-primary);
}

.tab-item__icon {
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.tab-item__icon svg {
  width: 24px;
  height: 24px;
}

.tab-item__label {
  font-size: var(--text-xs);
  font-family: var(--font-body);
  font-weight: 500;
  line-height: 1;
  letter-spacing: 0.01em;
}

.tab-bar__fab-slot {
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
}

.tab-bar__fab {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, calc(-50% - 12px));
  width: 56px;
  height: 56px;
  border-radius: var(--radius-full);
  background: var(--color-accent-primary);
  border: 3px solid var(--color-card);
  box-shadow: var(--shadow-md);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--color-on-accent);
  cursor: pointer;
  z-index: 1;
}

.tab-bar__fab svg {
  width: 22px;
  height: 22px;
}
</style>
