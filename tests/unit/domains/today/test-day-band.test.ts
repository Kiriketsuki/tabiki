import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import TestDay from '@/domains/today/components/TestDay.vue'
import { useTestDayStore } from '@/domains/today/stores/test-day-store'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { clock, setClockOffset } from '@/shared/clock'
import { sampleDevice } from '@test/helpers/backup-device'

const TRIP = 'portugal-sample'
let phone: Awaited<ReturnType<typeof sampleDevice>>
let unmount: () => void = () => undefined

const text = () => document.body.textContent ?? ''
const band = () => document.querySelector('.test-band')?.textContent ?? ''
const savedPlans = () =>
  phone.sql.prepare('SELECT trip_id FROM plan_snapshots').all().length
async function tap(name: string): Promise<void> {
  const button = [...document.querySelectorAll('button')].find(
    (candidate) => candidate.textContent?.trim() === name,
  )
  if (!button) throw new Error(`No button ${name}`)
  button.click()
  await flushPromises()
}

/** Shows the frame part of the test day on a real day. */
async function openApp(realDay: string): Promise<void> {
  vi.useFakeTimers({
    toFake: ['Date', 'setTimeout', 'clearTimeout'],
    now: new Date(realDay),
  })
  const page = { template: '<p />' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: page },
      { path: '/trips/:slug/today', name: 'today', component: page },
    ],
  })
  const pinia = createPinia()
  setActivePinia(pinia)
  const wrapper = mount(TestDay, {
    attachTo: document.body,
    global: {
      plugins: [router, pinia],
      provide: { [DB_KEY as symbol]: phone.db },
    },
  })
  unmount = () => wrapper.unmount()
}
async function openSheet(): Promise<void> {
  useTestDayStore().isSheetOpen = true
  await vi.waitFor(() =>
    expect(document.querySelectorAll('#test-day option')).not.toHaveLength(0),
  )
}
async function startTest(): Promise<void> {
  await openSheet()
  await tap('Start the test')
  await vi.waitFor(() => expect(band()).toContain('Test:'))
}
const editPlan = () =>
  phone.sql.exec("UPDATE items SET name = 'New' WHERE id = 'castle'")

beforeEach(async () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  localStorage.clear()
  phone = await sampleDevice()
  phone.sql.exec("DELETE FROM trips WHERE id = 'second'")
})
afterEach(() => {
  unmount()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
  setClockOffset(0)
  phone.sql.close()
})

describe('the start of a test', () => {
  it('begins at 09:00 on the first day and saves the plan', async () => {
    await openApp('2027-12-01T10:00:00Z')
    await startTest()
    expect(band()).toContain('Test: Mon 10 May, 09:00')
    expect(savedPlans()).toBe(1)
  })

  it('refuses while a real trip runs, and changes nothing', async () => {
    await openApp('2027-05-12T10:00:00Z')
    await openSheet()
    await tap('Start the test')
    await vi.waitFor(() =>
      expect(text()).toContain('A real trip runs today or starts tomorrow.'),
    )
    expect(band()).toBe('')
    expect(savedPlans()).toBe(0)
    expect(clock.now()).toEqual(new Date())
  })

  it('does not start when the phone cannot save the plan', async () => {
    await openApp('2027-12-01T10:00:00Z')
    await openSheet()
    vi.spyOn(phone.db, 'executeBatch').mockRejectedValue(new Error('broken'))
    await tap('Start the test')
    await vi.waitFor(() =>
      expect(text()).toContain('Tabiki could not do this. Try again.'),
    )
    expect(band()).toBe('')
    expect(clock.now()).toEqual(new Date())
  })

  it('keeps the saved plan when the first read of the app comes late', async () => {
    await openApp('2027-12-01T10:00:00Z')
    await openSheet()
    // The read starts between the saved plan and the new clock.
    const write = phone.db.executeBatch.bind(phone.db)
    vi.spyOn(phone.db, 'executeBatch').mockImplementationOnce(
      async (statements, check) => {
        await write(statements, check)
        vi.advanceTimersByTime(1000)
        await flushPromises()
      },
    )
    await tap('Start the test')
    await vi.waitFor(() => expect(band()).toContain('Test:'))
    await flushPromises()
    expect(savedPlans()).toBe(1)
  })
})

describe('the end of a test', () => {
  it('needs one tap and no answer when the plan is the same', async () => {
    await openApp('2027-12-01T10:00:00Z')
    await startTest()
    await tap('End')
    expect(clock.now()).toEqual(new Date())
    await vi.waitFor(() => expect(savedPlans()).toBe(0))
    expect(band()).toBe('')
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it('has the real clock before the database answers', async () => {
    await openApp('2027-12-01T10:00:00Z')
    await startTest()
    vi.spyOn(phone.db, 'execute').mockReturnValue(new Promise(() => undefined))
    await tap('End')
    expect(clock.now()).toEqual(new Date())
    expect(band()).toBe('')
  })

  it('asks about the changes when the test ends by itself', async () => {
    await openApp('2027-12-01T10:00:00Z')
    await startTest()
    editPlan()
    vi.setSystemTime(new Date('2027-12-02T10:00:00Z'))
    vi.advanceTimersByTime(60_000)
    await vi.waitFor(() =>
      expect(band()).toContain('The test changed your plan.'),
    )
    // The sheet does not open over the work of the person.
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it('explains why the old plan cannot come back, and keeps both ways open', async () => {
    await openApp('2027-12-01T10:00:00Z')
    await startTest()
    phone.sql.exec("DELETE FROM days WHERE date = '2027-05-16'")
    await tap('End')
    await vi.waitFor(() => expect(text()).toContain('The test is over'))
    await tap('Put the plan back')
    await vi.waitFor(() =>
      expect(text()).toContain('A day of the old plan is gone'),
    )
    expect(savedPlans()).toBe(1)
    await tap('Keep the changes')
    await vi.waitFor(() => expect(savedPlans()).toBe(0))
    expect(band()).toBe('')
  })
})
