import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import TestDay from '@/domains/today/components/TestDay.vue'
import { useTestDayStore } from '@/domains/today/stores/test-day-store'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { clock, setClockOffset } from '@/shared/clock'
import { sampleDevice } from '@test/helpers/backup-device'
import { stubLocalStorage } from '@test/helpers/fake-local-storage'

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
function openApp(realDay: string): void {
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
  stubLocalStorage()
  phone = await sampleDevice()
  phone.sql.exec("DELETE FROM trips WHERE id = 'second'")
})
afterEach(() => {
  unmount()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  setClockOffset(0)
  phone.sql.close()
})

describe('the start of a test', () => {
  it('begins at 09:00 on the first day and saves the plan', async () => {
    openApp('2027-12-01T10:00:00Z')
    await startTest()
    expect(band()).toContain('Test: Mon 10 May, 09:00')
    expect(savedPlans()).toBe(1)
  })

  it('refuses while a real trip runs, and changes nothing', async () => {
    openApp('2027-05-12T10:00:00Z')
    await openSheet()
    await tap('Start the test')
    await vi.waitFor(() =>
      expect(text()).toContain('A real trip runs today or starts tomorrow.'),
    )
    expect(band()).toBe('')
    expect(savedPlans()).toBe(0)
    expect(clock.now()).toEqual(new Date())
  })

  it('needs one tap on the page of a past trip', async () => {
    openApp('2027-12-01T10:00:00Z')
    useTestDayStore().wantedTripId = 'portugal-sample'
    await vi.waitFor(() => expect(band()).toContain('Test: Mon 10 May, 09:00'))
    await vi.waitFor(() =>
      expect(useTestDayStore().wantedTripId).toBeUndefined(),
    )
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it('opens the sheet with the reason when that one tap fails', async () => {
    openApp('2027-12-01T10:00:00Z')
    vi.spyOn(phone.db, 'executeBatch').mockRejectedValueOnce(new Error('no'))
    useTestDayStore().wantedTripId = 'portugal-sample'
    await vi.waitFor(() =>
      expect(document.querySelectorAll('#test-day option')).toHaveLength(8),
    )
    expect(text()).toContain('Tabiki could not do this. Try again.')
    await tap('Start the test')
    await vi.waitFor(() => expect(band()).toContain('Test: Mon 10 May, 09:00'))
    expect(useTestDayStore().wantedTripId).toBeUndefined()
  })

  it('does not start when the phone cannot save the plan', async () => {
    openApp('2027-12-01T10:00:00Z')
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
    openApp('2027-12-01T10:00:00Z')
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
    openApp('2027-12-01T10:00:00Z')
    await startTest()
    await tap('End')
    expect(clock.now()).toEqual(new Date())
    await vi.waitFor(() => expect(savedPlans()).toBe(0))
    expect(band()).toBe('')
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it('has the real clock before the database answers', async () => {
    openApp('2027-12-01T10:00:00Z')
    await startTest()
    vi.spyOn(phone.db, 'execute').mockReturnValue(new Promise(() => undefined))
    await tap('End')
    expect(clock.now()).toEqual(new Date())
    expect(band()).toBe('')
  })

  it('asks about the changes when the test ends by itself', async () => {
    openApp('2027-12-01T10:00:00Z')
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
    openApp('2027-12-01T10:00:00Z')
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

describe('a page that asks for the end of a test', () => {
  // One second after its start, a page looks for a changed plan. On a slow phone, a
  // person can tap during that read.
  it('opens the question also when the first read of the page ends late', async () => {
    openApp('2027-12-01T10:00:00Z')
    await startTest()
    editPlan()
    unmount()
    openApp('2027-12-01T10:05:00Z')
    expect(band()).toContain('Test:')

    let letGo = () => {}
    const held = new Promise<void>((resolve) => (letGo = resolve))
    const execute = phone.db.execute.bind(phone.db)
    const slow = vi
      .spyOn(phone.db, 'execute')
      .mockImplementation(async (sql, params) => {
        await held
        return execute(sql, params)
      })
    vi.advanceTimersByTime(1000)
    await flushPromises()
    expect(slow).toHaveBeenCalled()

    useTestDayStore().endAndAsk()
    letGo()
    await vi.waitFor(() => expect(text()).toContain('The test is over'))
    await flushPromises()
    expect(text()).toContain('Put the plan back')
  })
})
