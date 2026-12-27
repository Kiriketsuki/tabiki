import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import DateRangeWarning from '../DateRangeWarning.vue'

describe('DateRangeWarning', () => {
  it('renders nothing when outOfRangeDayCount is 0', () => {
    const wrapper = mount(DateRangeWarning, {
      props: { outOfRangeDayCount: 0 },
    })
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
  })

  it('uses singular copy for exactly 1 out-of-range day', () => {
    const wrapper = mount(DateRangeWarning, {
      props: { outOfRangeDayCount: 1 },
    })
    expect(wrapper.text()).toContain('1 day is before or after')
  })

  it('uses plural copy for 2+ out-of-range days', () => {
    const wrapper = mount(DateRangeWarning, {
      props: { outOfRangeDayCount: 3 },
    })
    expect(wrapper.text()).toContain('3 days are before or after')
  })

  it('is labelled as a status region', () => {
    const wrapper = mount(DateRangeWarning, {
      props: { outOfRangeDayCount: 2 },
    })
    expect(wrapper.find('[role="status"]').exists()).toBe(true)
  })

  it('says that the stops stay', () => {
    const wrapper = mount(DateRangeWarning, {
      props: { outOfRangeDayCount: 2 },
    })
    expect(wrapper.text()).toContain('Their stops stay in the trip')
  })

  it('names the dates that two days share', () => {
    const wrapper = mount(DateRangeWarning, {
      props: { outOfRangeDayCount: 0, doubleDates: ['2027-05-11'] },
    })
    expect(wrapper.text()).toBe(
      'Two days have the date 2027-05-11. Move the stops of one day to the other day, then open the trip again.',
    )
  })

  it('offers no removal without an empty day', () => {
    const wrapper = mount(DateRangeWarning, {
      props: { outOfRangeDayCount: 1 },
    })
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('removes empty days and then says nothing about stops', async () => {
    const wrapper = mount(DateRangeWarning, {
      props: { outOfRangeDayCount: 2, removableDayCount: 2 },
    })
    expect(wrapper.text()).not.toContain('Their stops stay')

    await wrapper.get('button').trigger('click')

    expect(wrapper.get('button').text()).toBe('Remove empty days')
    expect(wrapper.emitted('remove')).toHaveLength(1)
  })

  it('still says that stops stay when one day holds some', () => {
    const wrapper = mount(DateRangeWarning, {
      props: { outOfRangeDayCount: 2, removableDayCount: 1 },
    })
    expect(wrapper.text()).toContain('Their stops stay in the trip')
    expect(wrapper.get('button').text()).toBe('Remove empty day')
  })
})
