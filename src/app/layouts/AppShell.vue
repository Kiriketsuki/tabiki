<script setup lang="ts">
import { ref, inject } from 'vue'
import { RouterView, RouterLink, useRoute, useRouter } from 'vue-router'
import { useTabDirection } from '../composables/useTabDirection'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'

const route = useRoute()
const router = useRouter()
const { transitionName } = useTabDirection()
const sidebarCollapsed = ref(false)
const db = inject(DB_KEY)

async function createNewTrip(): Promise<void> {
  if (!db) return

  const repo = new TripRepository(db)
  const id = crypto.randomUUID()
  const today = new Date().toISOString().slice(0, 10)

  const trip = await repo.create({
    id,
    slug: id,
    format_version: '1.0',
    name: 'New Trip',
    start_date: today,
    end_date: today,
    home_currency: 'USD',
    status: 'planning',
    body: '',
    created_at: '',
    updated_at: '',
  })

  await router.push({ name: 'trip-detail', params: { slug: trip.slug } })
}
</script>

<template>
  <div class="app-shell">
    <!-- Desktop sidebar (lg+) -->
    <aside class="sidebar" :class="{ 'sidebar--collapsed': sidebarCollapsed }">
      <nav class="sidebar__nav" aria-label="Main navigation">
        <RouterLink
          to="/"
          class="sidebar__item"
          :class="{ 'sidebar__item--active': route.name === 'trips' }"
          :aria-label="sidebarCollapsed ? 'Trips' : undefined"
        >
          <span class="sidebar__item-icon">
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
          <span class="sidebar__item-label">Trips</span>
        </RouterLink>

        <RouterLink
          to="/map"
          class="sidebar__item"
          :class="{ 'sidebar__item--active': route.name === 'map' }"
          :aria-label="sidebarCollapsed ? 'Map' : undefined"
        >
          <span class="sidebar__item-icon">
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
              <path d="M12 21s-7-6.5-7-11a7 7 0 0 1 14 0c0 4.5-7 11-7 11z" />
              <circle cx="12" cy="10" r="3" />
            </svg>
          </span>
          <span class="sidebar__item-label">Map</span>
        </RouterLink>

        <RouterLink
          to="/settings"
          class="sidebar__item"
          :class="{ 'sidebar__item--active': route.name === 'settings' }"
          :aria-label="sidebarCollapsed ? 'Settings' : undefined"
        >
          <span class="sidebar__item-icon">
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
          <span class="sidebar__item-label">Settings</span>
        </RouterLink>
      </nav>

      <div class="sidebar__footer">
        <!-- FAB -->
        <button
          class="sidebar__fab"
          :class="{ 'sidebar__fab--icon-only': sidebarCollapsed }"
          aria-label="New trip"
          @click="createNewTrip"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
          <span class="sidebar__fab-label">New Trip</span>
        </button>

        <!-- Sidebar toggle -->
        <button
          class="sidebar__toggle"
          :aria-label="sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'"
          @click="sidebarCollapsed = !sidebarCollapsed"
        >
          <!-- Chevron right: expand -->
          <svg
            v-if="sidebarCollapsed"
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="m9 18 6-6-6-6" />
          </svg>
          <!-- Chevron left: collapse -->
          <svg
            v-else
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="m15 18-6-6 6-6" />
          </svg>
        </button>
      </div>
    </aside>

    <!-- Main body -->
    <div class="app-shell__body">
      <main class="app-shell__content">
        <RouterView v-slot="{ Component }">
          <Transition :name="transitionName" mode="out-in">
            <component :is="Component" :key="route.fullPath" />
          </Transition>
        </RouterView>
      </main>

      <!-- Mobile tab bar -->
      <nav class="tab-bar" aria-label="Main navigation">
        <!-- Left group: Trips + Map -->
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

          <RouterLink
            to="/map"
            class="tab-item"
            :class="{ 'tab-item--active': route.name === 'map' }"
            aria-label="Map"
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
                <path d="M12 21s-7-6.5-7-11a7 7 0 0 1 14 0c0 4.5-7 11-7 11z" />
                <circle cx="12" cy="10" r="3" />
              </svg>
            </span>
            <span class="tab-item__label">Map</span>
          </RouterLink>
        </div>

        <!-- Center FAB slot (visual placeholder) -->
        <div class="tab-bar__fab-slot" aria-hidden="true">
          <button class="tab-bar__fab" tabindex="-1" @click="createNewTrip">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.5"
              stroke-linecap="round"
              aria-hidden="true"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
        </div>

        <!-- Right group: Settings -->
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
    </div>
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
/* -----------------------------------------------------------------------
   Root shell
   ----------------------------------------------------------------------- */
.app-shell {
  height: 100dvh;
  display: flex;
  flex-direction: column;
  background: var(--color-bg);
  color: var(--color-ink);
  overflow: hidden;
}

/* Sidebar hidden on mobile */
.sidebar {
  display: none;
}

/* -----------------------------------------------------------------------
   Main body (content + tab bar)
   ----------------------------------------------------------------------- */
.app-shell__body {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  min-height: 0;
}

.app-shell__content {
  flex: 1;
  overflow: auto;
  position: relative;
  min-height: 0;
}

/* -----------------------------------------------------------------------
   Tab bar (mobile)
   ----------------------------------------------------------------------- */
.tab-bar {
  flex: 0 0 auto;
  display: grid;
  grid-template-columns: 1fr 72px 1fr;
  background: var(--color-surface);
  border-top: 1px solid var(--color-border);
  box-shadow: 0 -2px 8px oklch(0.25 0.04 60 / 0.06);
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

/* FAB center slot */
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
  border: 3px solid var(--color-bg);
  box-shadow: var(--shadow-md);
  display: flex;
  align-items: center;
  justify-content: center;
  color: oklch(0.98 0.01 75);
  cursor: pointer;
  z-index: 1;
}

.tab-bar__fab svg {
  width: 22px;
  height: 22px;
}

/* -----------------------------------------------------------------------
   Desktop sidebar (lg: ≥1024px)
   ----------------------------------------------------------------------- */
@media (min-width: 1024px) {
  .app-shell {
    flex-direction: row;
  }

  /* Show sidebar */
  .sidebar {
    display: flex;
    flex-direction: column;
    width: 240px;
    flex-shrink: 0;
    background: var(--color-surface);
    border-right: 1px solid var(--color-border);
    transition: width 220ms cubic-bezier(0.4, 0, 0.2, 1);
    overflow: hidden;
    padding-bottom: env(safe-area-inset-bottom);
    z-index: 20;
  }

  .sidebar--collapsed {
    width: 64px;
  }

  /* Nav items */
  .sidebar__nav {
    flex: 1;
    padding: var(--space-4) 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }

  .sidebar__item {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    text-decoration: none;
    color: var(--color-ink-dim);
    border-radius: var(--radius-md);
    margin: 0 var(--space-2);
    transition:
      background 150ms ease,
      color 150ms ease;
    white-space: nowrap;
    overflow: hidden;
    min-height: 44px;
  }

  .sidebar__item:hover {
    background: var(--color-border);
    color: var(--color-ink);
  }

  .sidebar__item--active {
    background: color-mix(
      in oklch,
      var(--color-accent-primary) 12%,
      transparent
    );
    color: var(--color-accent-primary);
  }

  .sidebar__item-icon {
    width: 24px;
    height: 24px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .sidebar__item-icon svg {
    width: 22px;
    height: 22px;
  }

  .sidebar__item-label {
    font-size: var(--text-sm);
    font-family: var(--font-body);
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* Footer: FAB + toggle */
  .sidebar__footer {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-2);
    border-top: 1px solid var(--color-border);
  }

  /* FAB button in sidebar */
  .sidebar__fab {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    background: var(--color-accent-primary);
    color: oklch(0.98 0.01 75);
    border: none;
    border-radius: var(--radius-md);
    cursor: pointer;
    font-size: var(--text-sm);
    font-family: var(--font-body);
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    transition:
      border-radius 220ms cubic-bezier(0.4, 0, 0.2, 1),
      padding 220ms cubic-bezier(0.4, 0, 0.2, 1),
      width 220ms cubic-bezier(0.4, 0, 0.2, 1);
    min-height: 44px;
    width: 100%;
  }

  .sidebar__fab--icon-only {
    border-radius: var(--radius-full);
    padding: var(--space-3);
    justify-content: center;
    width: 48px;
    align-self: center;
  }

  .sidebar__fab svg {
    width: 20px;
    height: 20px;
    flex-shrink: 0;
  }

  .sidebar__fab-label {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .sidebar__fab--icon-only .sidebar__fab-label {
    display: none;
  }

  /* Toggle button */
  .sidebar__toggle {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-ink-dim);
    cursor: pointer;
    align-self: center;
    transition:
      background 150ms ease,
      color 150ms ease;
    flex-shrink: 0;
  }

  .sidebar__toggle:hover {
    background: var(--color-border);
    color: var(--color-ink);
  }

  .sidebar__toggle svg {
    width: 16px;
    height: 16px;
  }

  /* Hide tab bar on desktop */
  .tab-bar {
    display: none;
  }
}
</style>
