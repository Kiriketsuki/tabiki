import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import DayList from '../DayList.vue'
import type { PersistedDay } from '@/domains/trip/models/persisted'

function makeDay(overrides: Partial<PersistedDay> = {}): PersistedDay {
  return {
    id: 'day-1',
    trip_id: 'trip-1',
    format_version: '1',
    date: '2026-04-01',
    day_number: 1,
    body: '',
    ...overrides,
  }
}

vi.mock('../DayCardCollapsed.vue', () => ({
  default: {
    name: 'DayCardCollapsed',
    props: ['day'],
    template: '<div data-testid="collapsed-day">{{ day.id }}</div>',
  },
}))

vi.mock('../DayCardExpanded.vue', () => ({
  default: {
    name: 'DayCardExpanded',
    props: ['day'],
    template: '<div data-testid="expanded-day">{{ day.id }}</div>',
  },
}))

describe('DayList', () => {
  it('renders the add-day control when at least one day exists', () => {
    const wrapper = mount(DayList, {
      props: {
        days: [makeDay()],
        itemsByDayId: new Map(),
      },
    })

    expect(wrapper.get('[data-testid="add-day"]').text()).toContain('Add day')
  })

  it('emits add-day when the add-day control is clicked', async () => {
    const wrapper = mount(DayList, {
      props: {
        days: [makeDay()],
        itemsByDayId: new Map(),
      },
    })

    await wrapper.get('[data-testid="add-day"]').trigger('click')

    expect(wrapper.emitted('add-day')).toEqual([[]])
  })

  it('disables the add-day control while a day is being added', async () => {
    const wrapper = mount(DayList, {
      props: {
        days: [makeDay()],
        itemsByDayId: new Map(),
        isAddingDay: true,
      },
    })

    expect(
      wrapper.get('[data-testid="add-day"]').attributes('disabled'),
    ).toBeDefined()

    await wrapper.get('[data-testid="add-day"]').trigger('click')

    expect(wrapper.emitted('add-day')).toBeUndefined()
  })

  it('keeps the add-day control visible when no days exist yet', () => {
    const wrapper = mount(DayList, {
      props: {
        days: [],
        itemsByDayId: new Map(),
      },
    })

    expect(wrapper.get('[data-testid="add-day"]').text()).toContain('Add day')
  })
})
