import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import AppShell from '@/app/layouts/AppShell.vue'
// The store loads this file later. Load it first, so that no test waits for a file.
import '@/domains/today/active-trip'
import * as trips from '@/domains/today/near-trips'
import { useActiveTripStore } from '@/domains/today/stores/active-trip-store'
import { useTestDayStore } from '@/domains/today/stores/test-day-store'
import { rememberTrips } from '@/domains/today/today-tab'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { setClockOffset } from '@/shared/clock'
import { sampleDevice } from '@test/helpers/backup-device'

const TRIP = 'portugal-sample'
const TODAY = '/trips/portugal-sample/today'
const DURING = new Date('2027-05-13T11:00:00Z')
const AFTER = new Date('2027-12-01T11:00:00Z')
const TEST = { moment: DURING, zone: 'Europe/Lisbon' }
const read = trips.findNearTrips
let phone: Awaited<ReturnType<typeof sampleDevice>>

beforeEach(async () => {
  phone = await sampleDevice()
  phone.sql.exec("DELETE FROM trips WHERE id = 'second'")
  vi.useFakeTimers({
    now: AFTER,
    toFake: ['Date', 'setTimeout', 'clearTimeout'],
  })
  vi.spyOn(trips, 'findNearTrips')
  rememberTrips([])
})
enableAutoUnmount(afterEach)
afterEach(() => {
  phone.sql.close()
  setClockOffset(0)
  localStorage.clear()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

async function openSettings() {
  const component = { render: () => null }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component },
      { path: '/settings', component },
      { path: '/trips/:slug/today', name: 'today', component },
    ],
  })
  await router.push('/settings')
  const view = mount(AppShell, {
    global: {
      plugins: [createPinia(), router],
      provide: { [DB_KEY as symbol]: phone.db },
      stubs: {
        TestDay: true,
        RadialFab: true,
        NewTripModal: true,
        PageNotice: true,
      },
    },
  })
  const tab = () => view.findAll('a[aria-label="Today"]')[0]?.attributes('href')
  return { router, tab, active: useActiveTripStore(), day: useTestDayStore() }
}

// Keep the real trips and both stores. Only choose when a read can answer.
function holdNextRead() {
  const gate = Promise.withResolvers<void>()
  vi.mocked(trips.findNearTrips).mockImplementationOnce(async (...args) => {
    const answer = await read(...args)
    await gate.promise
    return answer
  })
  return async () => {
    gate.resolve()
    await flushPromises()
  }
}

async function crossFirstSecond(change: () => unknown) {
  const finishChange = holdNextRead()
  await change()
  await flushPromises()
  const finishStart = holdNextRead()
  await vi.advanceTimersByTimeAsync(1000)
  await finishChange()
  await finishStart()
}

it('removes Today when End still waits at the first second', async () => {
  const { router, tab, active, day } = await openSettings()
  day.show(TRIP, TEST)
  await router.push(TODAY)
  await flushPromises()
  expect(tab()).toBe(TODAY)
  await crossFirstSecond(() => day.end())
  expect(active.slug).toBeUndefined()
  expect(tab()).toBeUndefined()
})

it('shows Today when a test day starts during the first second', async () => {
  const { tab, active, day } = await openSettings()
  await crossFirstSecond(() => day.show(TRIP, TEST))
  expect(active.slug).toBe(TRIP)
  expect(tab()).toBe(TODAY)
})

it('shows a real trip on the first page change after an empty list', async () => {
  vi.setSystemTime(DURING)
  const { router, tab, active } = await openSettings()
  expect(tab()).toBeUndefined()
  await crossFirstSecond(() => router.push('/'))
  expect(active.slug).toBe(TRIP)
  expect(tab()).toBe(TODAY)
})

it('paints the saved tab at once and leaves the first second for the page', async () => {
  vi.setSystemTime(DURING)
  rememberTrips([
    { id: TRIP, slug: TRIP, start_date: '2027-05-10', end_date: '2027-05-16' },
  ])
  const { tab } = await openSettings()
  expect(tab()).toBe(TODAY)
  await vi.advanceTimersByTimeAsync(999)
  expect(trips.findNearTrips).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(trips.findNearTrips).toHaveBeenCalledOnce()
})

it('shows the first answer on a phone with no saved list', async () => {
  localStorage.clear()
  vi.setSystemTime(DURING)
  const { tab } = await openSettings()
  expect(tab()).toBeUndefined()
  await vi.advanceTimersByTimeAsync(1000)
  expect(tab()).toBe(TODAY)
})

it('keeps the bar still until the next page when the saved list came first', async () => {
  vi.setSystemTime(DURING)
  const { router, tab, active } = await openSettings()
  await vi.advanceTimersByTimeAsync(1000)
  expect(active.slug).toBe(TRIP)
  expect(tab()).toBeUndefined()
  await router.push('/')
  await flushPromises()
  expect(tab()).toBe(TODAY)
})

it('does not repeat a page read that finishes before the first second', async () => {
  vi.setSystemTime(DURING)
  const { router, tab } = await openSettings()
  await router.push('/')
  await flushPromises()
  expect(tab()).toBe(TODAY)
  await vi.advanceTimersByTimeAsync(1000)
  expect(trips.findNearTrips).toHaveBeenCalledOnce()
})

it('ignores a late start read after a new page finds the trip', async () => {
  const { router, tab } = await openSettings()
  const finishStart = holdNextRead()
  await vi.advanceTimersByTimeAsync(1000)
  vi.setSystemTime(DURING)
  await router.push('/')
  await flushPromises()
  expect(tab()).toBe(TODAY)
  await finishStart()
  expect(tab()).toBe(TODAY)
})

it.each(['older', 'newer'])(
  'keeps the last page when the %s read finishes first',
  async (order) => {
    const { router, tab } = await openSettings()
    const older = holdNextRead()
    await router.push('/')
    await flushPromises()
    vi.setSystemTime(DURING)
    const newer = holdNextRead()
    await router.push('/settings')
    await flushPromises()
    if (order === 'older') {
      await older()
      await newer()
    } else {
      await newer()
      await older()
    }
    expect(tab()).toBe(TODAY)
  },
)

it('asks again on the next page after a read fails', async () => {
  vi.setSystemTime(DURING)
  const { router, tab } = await openSettings()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.mocked(trips.findNearTrips).mockRejectedValueOnce(new Error('busy'))
  await router.push('/')
  await flushPromises()
  expect(tab()).toBeUndefined()
  await router.push('/settings')
  await flushPromises()
  expect(tab()).toBe(TODAY)
})
