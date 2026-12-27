import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import MergeView from '@/domains/trip-data/components/MergeView.vue'
import type {
  DayConflict,
  MergePlan,
} from '@/domains/trip-data/types/import-types'

const conflictOn = (date: string): DayConflict =>
  ({
    date,
    existingDay: { day_number: 1 },
    existingItems: [{ id: 'walk', name: `Own walk ${date}`, type: 'activity' }],
    incomingItems: [{ id: 'walk', name: `New walk ${date}`, type: 'activity' }],
  }) as unknown as DayConflict

const PLAN = {
  conflictingDays: [conflictOn('2027-05-10'), conflictOn('2027-05-11')],
} as unknown as MergePlan

const MESSAGE = 'Keep at least one stop on this day.'

describe('MergeView with every stop of a day off', () => {
  it('names the problem and does not apply the merge', async () => {
    const wrapper = mount(MergeView, { props: { mergePlan: PLAN } })
    await wrapper.vm.$nextTick()
    const press = (label: string) =>
      wrapper
        .findAll('button')
        .find((button) => button.text() === label)!
        .trigger('click')
    const ownStop = () => wrapper.find('[role="checkbox"]')

    await ownStop().trigger('click')
    expect(wrapper.text()).toContain(MESSAGE)

    await wrapper.find('[aria-label="Next day"]').trigger('click')
    expect(wrapper.text()).not.toContain(MESSAGE)

    await press('Save this trip')
    expect(wrapper.emitted('apply')).toBeUndefined()
    expect(wrapper.text()).toContain('Day 1 of 2 to compare')
    expect(wrapper.text()).toContain(MESSAGE)

    await ownStop().trigger('click')
    expect(wrapper.text()).not.toContain(MESSAGE)
    await press('Save this trip')
    expect(wrapper.emitted('apply')).toHaveLength(1)
  })
})
