import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import DayChipBar from '@/domains/map/components/DayChipBar.vue'
import type { PersistedDay } from '@/domains/trip/models/persisted'

const days: PersistedDay[] = [
  {
    id: 'day-1',
    trip_id: 'japan-2026',
    format_version: '1.0',
    date: '2026-04-01',
    day_number: 1,
    title: 'Tokyo',
    body: '',
  },
  {
    id: 'day-2',
    trip_id: 'japan-2026',
    format_version: '1.0',
    date: '2026-04-02',
    day_number: 2,
    title: 'Kyoto',
    body: '',
  },
]

describe('DayChipBar', () => {
  it('emits all and day selections', async () => {
    const wrapper = mount(DayChipBar, {
      props: {
        days,
        activeDayId: 'day-2',
      },
    })

    await wrapper.get('[data-testid="day-chip-all"]').trigger('click')
    await wrapper.get('[data-testid="day-chip-day-1"]').trigger('click')

    expect(wrapper.emitted('select-day')).toEqual([[null], ['day-1']])
    expect(
      wrapper.get('[data-testid="day-chip-day-2"]').attributes('aria-pressed'),
    ).toBe('true')
  })
})
