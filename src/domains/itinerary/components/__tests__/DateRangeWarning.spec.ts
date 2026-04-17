import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import DateRangeWarning from '../DateRangeWarning.vue';

describe('DateRangeWarning', () => {
  it('renders nothing when outOfRangeDayCount is 0', () => {
    const wrapper = mount(DateRangeWarning, {
      props: { outOfRangeDayCount: 0 },
    });
    expect(wrapper.find('[role="status"]').exists()).toBe(false);
  });

  it('uses singular copy for exactly 1 out-of-range day', () => {
    const wrapper = mount(DateRangeWarning, {
      props: { outOfRangeDayCount: 1 },
    });
    expect(wrapper.text()).toContain('1 day falls outside');
  });

  it('uses plural copy for 2+ out-of-range days', () => {
    const wrapper = mount(DateRangeWarning, {
      props: { outOfRangeDayCount: 3 },
    });
    expect(wrapper.text()).toContain('3 days fall outside');
  });

  it('is labelled as a status region', () => {
    const wrapper = mount(DateRangeWarning, {
      props: { outOfRangeDayCount: 2 },
    });
    expect(wrapper.find('[role="status"]').exists()).toBe(true);
  });

  it('mentions that no data was changed', () => {
    const wrapper = mount(DateRangeWarning, {
      props: { outOfRangeDayCount: 2 },
    });
    expect(wrapper.text()).toContain('No data was changed');
  });
});
