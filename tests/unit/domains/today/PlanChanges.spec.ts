import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PlanChanges from '@/domains/today/components/PlanChanges.vue'
import { forgetGoneTrips } from '@/domains/sharing/forget-followed'
import { forgetSeenPlan, readSeenPlan } from '@/domains/today/seen-plan'
import type { TodayTrip } from '@/domains/today/timeline'
import { instantAt } from '@/shared/clock'
import { makeMockAdapter } from '@test/helpers/makeMockAdapter'
import { changeItem, sampleTrip } from '@test/helpers/sample-trip'
import { createPinia, setActivePinia } from 'pinia'

const TRIP = 'shared-0123456789abcdef0123456789abcdef'
const sample = sampleTrip()
const today = sample.items.filter(
  ({ day_id, time_start }) =>
    time_start &&
    sample.days.find(({ id }) => id === day_id)?.date === '2027-05-14',
)
/** The planner skips the last stops of the day. */
const skipLast = (count: number): TodayTrip =>
  today
    .slice(-count)
    .reduce<TodayTrip>(
      (trip, { id }) => changeItem(trip, id, { skipped: true }),
      sample,
    )

const open = (trip: TodayTrip) =>
  mount(PlanChanges, {
    props: {
      db: makeMockAdapter(),
      tripId: TRIP,
      trip,
      date: '2027-05-14',
      now: instantAt('2027-05-14', '07:00', 'Europe/Lisbon'),
      phoneZone: 'Europe/Lisbon',
    },
  })

describe('the lines for a changed plan', () => {
  beforeEach(() => {
    localStorage.clear()
    forgetSeenPlan(TRIP)
    vi.stubGlobal('innerHeight', 800)
    setActivePinia(createPinia())
  })

  it('stays away at the first look, and remembers this plan', () => {
    expect(open(sample).find('section').exists()).toBe(false)
    expect(readSeenPlan(TRIP)?.length).toBeGreaterThan(20)
  })

  it('shows a change that came while the app was closed, until the tap', async () => {
    open(sample).unmount()
    const page = open(skipLast(1))
    expect(page.text()).toContain('The plan changed.')
    expect(page.findAll('p')).toHaveLength(1)

    await page.get('button').trigger('click')
    expect(page.find('section').exists()).toBe(false)
    page.unmount()
    expect(open(skipLast(1)).find('section').exists()).toBe(false)
  })

  it('shows a change that comes while the page is open', async () => {
    const page = open(sample)
    await page.setProps({ trip: skipLast(1) })
    await flushPromises()
    expect(page.text()).toContain('Skipped:')
  })

  it('shows three lines, and a tap opens all of them', async () => {
    open(sample).unmount()
    const page = open(skipLast(5))
    expect(page.findAll('p')).toHaveLength(3)
    const more = page.get('.plan-changes__more')
    expect(more.text()).toBe('and 2 more changes')
    await more.trigger('click')
    expect(page.findAll('p')).toHaveLength(5)
    expect(page.find('.plan-changes__more').exists()).toBe(false)

    await page.get('button').trigger('click')
    expect(page.find('section').exists()).toBe(false)
  })

  it('takes over only the lines on the page', async () => {
    open(sample).unmount()
    const page = open(skipLast(5))
    await page.get('button').trigger('click')
    expect(page.findAll('p')).toHaveLength(2)
  })

  it('keeps the plan in the memory while the storage is full', async () => {
    const full = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new DOMException('full', 'QuotaExceededError')
      })
    open(sample).unmount()
    expect(localStorage.length).toBe(0)
    const page = open(sample)
    full.mockRestore()

    // The next version finds free space, and the old plan goes there first.
    await page.setProps({ trip: skipLast(1) })
    await flushPromises()
    expect(page.text()).toContain('Skipped:')
    expect(localStorage.length).toBe(1)
    page.unmount()
    expect(open(skipLast(1)).text()).toContain('Skipped:')
  })

  it('shows one line on a small phone, and a tap opens the others', async () => {
    vi.stubGlobal('innerHeight', 568)
    open(sample).unmount()
    const page = open(skipLast(3))
    expect(page.findAll('p')).toHaveLength(1)
    await page.get('.plan-changes__more').trigger('click')
    expect(page.findAll('p')).toHaveLength(3)
  })

  it('forgets the plan with the trip', async () => {
    open(sample).unmount()
    await forgetGoneTrips(new Set())
    expect(readSeenPlan(TRIP)).toBeUndefined()
  })
})
