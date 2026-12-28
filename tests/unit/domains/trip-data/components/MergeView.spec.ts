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
  incoming: { days: [] },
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
    incoming: { days: [] },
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

describe('MergeView with a stop on another day', () => {
  const dinner = {
    id: 'dinner',
    name: 'Dinner',
    type: 'meal',
    time_start: '19:30',
  }
  const day = (date: string, day_number: number) => ({
    id: date,
    date,
    day_number,
    body: '',
  })
  const own = [day('2027-05-11', 2), day('2027-05-13', 4)]
  const file = [
    { ...own[0], items: [] },
    { ...own[1], items: [{ ...dinner, time_start: '20:00' }] },
  ]
  const plan = {
    existing: {
      days: own,
      items: [{ ...dinner, day_id: own[0].id, sort_order: 0 }],
    },
    incoming: { days: file },
    unchangedDays: [],
    conflictingDays: [0, 1].map((index) => ({
      date: own[index].date,
      existingDay: own[index],
      incomingDay: file[index],
      existingItems: index === 0 ? [{ ...dinner, day_id: own[0].id }] : [],
      incomingItems: file[index].items,
    })),
  } as unknown as MergePlan

  it('asks one time and shows the answer on both days', async () => {
    const wrapper = mount(MergeView, { props: { mergePlan: plan } })
    await wrapper.vm.$nextTick()
    const press = (label: string) =>
      wrapper
        .findAll('button')
        .find((button) => button.text() === label)!
        .trigger('click')
    const chosen = () => wrapper.get('.moves [aria-pressed="true"]').text()

    expect(wrapper.get('.merge-view__count').text()).toBe(
      'No stop is the same. 1 moved to another day.',
    )
    const moves = wrapper.get('.moves')
    expect(moves.get('p').text()).toBe(
      'Dinner moved from day\u00a02 to day\u00a04.',
    )
    expect(moves.text()).toContain('Yours: 19:30')
    expect(moves.text()).toContain('From the file: 20:00')
    expect(chosen()).toBe('Stay on day\u00a02')
    expect(wrapper.find('[role="checkbox"]').exists()).toBe(false)
    expect(wrapper.get('.merge__moved').text()).toContain('Stays on this day')

    await press('Move to day\u00a04')
    expect(chosen()).toBe('Move to day\u00a04')
    expect(wrapper.get('.merge__moved').text()).toContain('Moves to day\u00a04')
    expect(wrapper.get('.merge__moved').text()).toContain('19:30')
    expect(wrapper.text()).not.toContain(MESSAGE)
    await wrapper.get('[aria-label="Next day"]').trigger('click')
    expect(wrapper.get('.merge__moved').text()).toContain(
      'Comes from day\u00a02',
    )
    expect(wrapper.get('.merge__moved').text()).toContain('20:00')

    await press('Save this trip')
    const [choices, decisions] = wrapper.emitted('apply')![0]
    expect(choices).toBeInstanceOf(Map)
    expect([...(decisions as Map<string, boolean>)]).toEqual([['dinner', true]])
  })

  it('follows a day from the file until the person decides', async () => {
    const wrapper = mount(MergeView, { props: { mergePlan: plan } })
    await wrapper.vm.$nextTick()
    const press = (label: string) =>
      wrapper
        .findAll('button')
        .find((button) => button.text() === label)!
        .trigger('click')
    const chosen = () => wrapper.get('.moves [aria-pressed="true"]').text()

    await press('Take from the file')
    expect(chosen()).toBe('Move to day\u00a04')
    await press('Stay on day\u00a02')
    await press('Take from the file')
    expect(chosen()).toBe('Stay on day\u00a02')
  })

  it('puts the stop between the others by its time', async () => {
    const early = {
      id: 'walk',
      name: 'Walk',
      type: 'activity',
      time_start: '09:00',
    }
    const late = {
      id: 'show',
      name: 'Show',
      type: 'activity',
      time_start: '22:00',
    }
    const [first, second] = plan.conflictingDays
    const busy = {
      ...plan,
      conflictingDays: [
        {
          ...first,
          existingItems: [early, ...first.existingItems, late],
          incomingItems: [early, late],
        },
        second,
      ],
    } as unknown as MergePlan
    const wrapper = mount(MergeView, { props: { mergePlan: busy } })
    await wrapper.vm.$nextTick()

    expect(
      wrapper.findAll('.merge-stop__name').map((name) => name.text()),
    ).toEqual(['Walk', 'Dinner', 'Show'])
  })
})
