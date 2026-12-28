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
    existingDay: { day_number: 1, body: '' },
    incomingDay: { body: '' },
    existingItems: [{ id: 'walk', name: `Own walk ${date}`, type: 'activity' }],
    incomingItems: [{ id: 'walk', name: `New walk ${date}`, type: 'activity' }],
  }) as unknown as DayConflict

const PLAN = {
  existing: { days: [], items: [] },
  unchangedDays: [],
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

describe('MergeView with one changed stop on a day of six', () => {
  const NAMES = ['Walk', 'Museum', 'Lunch', 'Tram', 'Dinner']
  const stops = [
    ...NAMES.map((name, index) => ({
      id: name,
      name,
      type: 'activity',
      time_start: `0${index + 1}:00`,
      time_end: `0${index + 2}:00`,
    })),
  ]
  const night = (cost?: object) => ({
    id: 'Concert',
    name: 'Concert',
    type: 'activity',
    time_start: '21:00',
    time_end: '22:00',
    cost,
  })
  const plan = {
    existing: {
      days: [{ id: 'other', date: '2027-05-11' }],
      items: [{ id: 'a', day_id: 'other' }],
    },
    unchangedDays: ['2027-05-11'],
    conflictingDays: [
      {
        date: '2027-05-10',
        existingDay: { day_number: 1, body: '' },
        incomingDay: { body: '' },
        existingItems: [...stops, night()],
        incomingItems: [
          ...stops.map((stop) => ({ ...stop, id: `file-${stop.id}` })),
          night({ amount: 20, currency: 'EUR' }),
        ],
      },
    ],
  } as unknown as MergePlan

  const open = async () => {
    const wrapper = mount(MergeView, { props: { mergePlan: plan } })
    await wrapper.vm.$nextTick()
    return wrapper
  }

  it('starts with the count and shows a box for the changed stop only', async () => {
    const wrapper = await open()
    expect(wrapper.find('p').text()).toBe(
      '6 stops are the same. 1 is different.',
    )
    const boxes = wrapper.findAll('[role="checkbox"]')
    expect(boxes).toHaveLength(2)
    expect(boxes[0].text()).toContain('No price')
    expect(boxes[1].text()).toContain('EUR 20.00')

    const same = wrapper.findAll('.merge__same')
    expect(same.map((row) => row.get('bdi').text())).toEqual(NAMES)
    expect(same[0].text()).toContain('The same in both')
    expect(same[0].find('[tabindex]').exists()).toBe(false)
  })

  it('counts an equal stop for the day and warns about the changed one only', async () => {
    const wrapper = await open()
    const [yours, incoming] = wrapper.findAll('[role="checkbox"]')
    await yours.trigger('click')
    expect(wrapper.text()).not.toContain(MESSAGE)

    await yours.trigger('click')
    expect(wrapper.text()).not.toContain('at the same time')
    await incoming.trigger('keydown', { key: ' ' })
    expect(wrapper.text()).toContain('Two stops are at the same time')
  })
})
