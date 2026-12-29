/**
 * Regression tests for M1/M2 — map lifecycle stabilization PR1
 *
 * Root cause: AppShell used `:key="route.fullPath"` on RouterView, which caused
 * TripDetailView (and therefore TripMapSurface/MapCanvas) to be fully destroyed
 * and recreated whenever the URL query string changed (e.g., tab switches that
 * append `?sheet=bookings`).
 *
 * Fix: changed to `:key="route.path"` so query-only navigation is not treated
 * as a new component tree.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { config, flushPromises, mount } from '@vue/test-utils'
import { PlainError } from '@/domains/trip-data/services/plain-error'
import { createMemoryHistory, createRouter } from 'vue-router'
import { defineComponent, h, onMounted, onUnmounted } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import AppShell from '../AppShell.vue'
import { DB_KEY } from '@/domains/trip-data/injection-keys'

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock('@/app/composables/useTabDirection', () => ({
  useTabDirection: () => ({ transitionName: 'none' }),
}))

const mockPreferences = {
  defaultHomeCurrency: 'EUR',
}

vi.mock('@/shared/stores/preferences-store', () => ({
  usePreferencesStore: () => mockPreferences,
}))

vi.mock('@/app/components/RadialFab.vue', () => ({
  default: {
    name: 'RadialFab',
    props: ['suppressClose', 'inTrip'],
    emits: ['choose'],
    methods: { close() {}, focus() {} },
    template: '<button data-testid="radial-fab" />',
  },
}))

const createSpy = vi.fn().mockResolvedValue({
  trip: { slug: 'new-trip' },
  createdDayNumbers: [1, 2, 3, 4, 5],
})

vi.mock('@/domains/trip/components/NewTripModal.vue', () => ({
  default: {
    name: 'NewTripModal',
    props: ['open', 'errorMessage'],
    emits: ['close', 'submit'],
    template:
      '<div data-testid="new-trip-modal">' +
      "<button data-testid=\"new-trip-modal-submit\" @click=\"$emit('submit', { name: 'EUR Trip', start_date: '2026-07-01', end_date: '2026-07-05' })\" />" +
      '</div>',
  },
}))

vi.mock('@/domains/trip/repositories/TripRepository', () => ({
  TripRepository: vi.fn().mockImplementation(() => ({
    createWithDays: createSpy,
  })),
}))

// ── Test component that tracks its own mount/unmount lifecycle ─────────────

let mountCount = 0
let unmountCount = 0

const TrackedPage = defineComponent({
  name: 'TrackedPage',
  setup() {
    onMounted(() => {
      mountCount++
    })
    onUnmounted(() => {
      unmountCount++
    })
    return () => h('div', { 'data-testid': 'tracked-page' }, 'trip page')
  },
})

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/trips/:slug', name: 'trip-detail', component: TrackedPage },
      { path: '/other/:slug', component: { template: '<div>other</div>' } },
      { path: '/settings', component: { template: '<div>settings</div>' } },
      { path: '/', component: { template: '<div>home</div>' } },
    ],
  })
}

// ── Suite ──────────────────────────────────────────────────────────────────

describe('AppShell — M1/M2 route key stability', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    mountCount = 0
    unmountCount = 0
    mockPreferences.defaultHomeCurrency = 'EUR'
    createSpy.mockClear()
    // Stub <Transition> to prevent async leave/enter sequencing in jsdom
    config.global.stubs = { Transition: { template: '<slot />' } }
  })

  afterEach(() => {
    config.global.stubs = {}
  })

  it('does NOT remount the route component when only the query changes (tab switch)', async () => {
    const router = makeRouter()
    await router.push('/trips/japan-2026?sheet=plan')
    await router.isReady()

    mount(AppShell, {
      global: {
        plugins: [router],
        provide: { [DB_KEY as symbol]: null },
        stubs: { Transition: { template: '<slot />' } },
      },
    })

    // Wait for the initial render to settle
    await router.isReady()
    expect(mountCount).toBe(1)
    expect(unmountCount).toBe(0)

    // Simulate a tab switch: only ?sheet= changes, path stays the same
    await router.push('/trips/japan-2026?sheet=bookings')

    expect(mountCount).toBe(1) // NOT remounted — key did not change
    expect(unmountCount).toBe(0) // NOT unmounted
  })

  it('does NOT remount when switching from one sheet to another sheet', async () => {
    const router = makeRouter()
    await router.push('/trips/tokyo?sheet=bookings')
    await router.isReady()

    mount(AppShell, {
      global: {
        plugins: [router],
        provide: { [DB_KEY as symbol]: null },
        stubs: { Transition: { template: '<slot />' } },
      },
    })

    await router.isReady()
    expect(mountCount).toBe(1)

    await router.push('/trips/tokyo?sheet=budget')

    expect(mountCount).toBe(1)
    expect(unmountCount).toBe(0)
  })

  it('DOES remount when navigating to a different trip slug (path changes)', async () => {
    const router = makeRouter()
    await router.push('/trips/japan-2026')
    await router.isReady()

    mount(AppShell, {
      global: {
        plugins: [router],
        provide: { [DB_KEY as symbol]: null },
        stubs: { Transition: { template: '<slot />' } },
      },
    })

    await router.isReady()
    expect(mountCount).toBe(1)

    // Different path → key changes → remount expected
    await router.push('/trips/tokyo-trip')

    expect(mountCount).toBe(2)
  })
})

// ── M2: mapInstance identity across tab switches ───────────────────────────
//
// M1 tests above prove the route component is not remounted on query-only nav.
// This suite closes O4 from the PR #156 council: a direct assertion that the
// simulated "map instance" object retains the same reference across tab switches.
// If AppShell were to key on route.fullPath again, the component would unmount
// and remount, creating a new instance object — and this test would fail.

describe('AppShell — M2 mapInstance identity', () => {
  let originalInstance: object | null = null
  let currentInstance: object | null = null

  // A component that simulates owning a MapLibre instance.
  // Each mount() call would create a distinct object; identity survives only
  // if the component is never unmounted/remounted.
  const MapInstancePage = defineComponent({
    name: 'MapInstancePage',
    setup() {
      const instance = { _mapId: Symbol('maplibre') }
      onMounted(() => {
        currentInstance = instance
        if (originalInstance === null) originalInstance = instance
      })
      onUnmounted(() => {
        currentInstance = null
      })
      return () => h('div', 'trip with map')
    },
  })

  beforeEach(() => {
    setActivePinia(createPinia())
    originalInstance = null
    currentInstance = null
    config.global.stubs = { Transition: { template: '<slot />' } }
  })

  afterEach(() => {
    config.global.stubs = {}
  })

  it('M2 — same map instance is retained across tab switches (?sheet= query changes)', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        {
          path: '/trips/:slug',
          name: 'trip-detail',
          component: MapInstancePage,
        },
        { path: '/settings', component: { template: '<div>settings</div>' } },
        { path: '/', component: { template: '<div>home</div>' } },
      ],
    })

    await router.push('/trips/tokyo?sheet=bookings')
    await router.isReady()

    mount(AppShell, {
      global: {
        plugins: [router],
        provide: { [DB_KEY as symbol]: null },
        stubs: { Transition: { template: '<slot />' } },
      },
    })

    await router.isReady()
    expect(originalInstance).not.toBeNull()

    // Simulate two tab switches (query-only navigation)
    await router.push('/trips/tokyo?sheet=budget')
    await router.push('/trips/tokyo?sheet=plan')

    // The instance must be the identical object — not a new one, not null
    expect(currentInstance).toBe(originalInstance)
    expect(currentInstance).not.toBeNull()
  })
})

describe('AppShell — new trip defaults', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    createSpy.mockClear()
    mockPreferences.defaultHomeCurrency = 'EUR'
    config.global.stubs = { Transition: { template: '<slot />' } }
  })

  afterEach(() => {
    config.global.stubs = {}
  })

  it('tells the person to check the year of a long trip', async () => {
    const router = makeRouter()
    await router.push('/')
    await router.isReady()
    const wrapper = mount(AppShell, {
      global: { plugins: [router], provide: { [DB_KEY as symbol]: {} } },
    })
    wrapper.getComponent({ name: 'RadialFab' }).vm.$emit('choose', 'new')
    await flushPromises()
    const message =
      'This trip is too long for Tabiki. It has more than 900 days. Look at the year of its dates.'
    createSpy.mockRejectedValueOnce(new PlainError(message))
    await wrapper.get('[data-testid="new-trip-modal-submit"]').trigger('click')
    await flushPromises()
    const modal = wrapper.getComponent({ name: 'NewTripModal' })
    expect(modal.props('errorMessage')).toBe(message)
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('uses the preferred home currency when creating a new trip', async () => {
    const router = makeRouter()
    await router.push('/')
    await router.isReady()

    const wrapper = mount(AppShell, {
      global: {
        plugins: [router],
        provide: { [DB_KEY as symbol]: {} },
        stubs: { Transition: { template: '<slot />' } },
      },
    })

    wrapper.getComponent({ name: 'RadialFab' }).vm.$emit('choose', 'new')
    await flushPromises()
    await wrapper.find('[data-testid="new-trip-modal-submit"]').trigger('click')

    expect(createSpy).toHaveBeenCalledOnce()
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        home_currency: 'EUR',
        name: 'EUR Trip',
        start_date: '2026-07-01',
        end_date: '2026-07-05',
      }),
      undefined,
    )
  })
})
