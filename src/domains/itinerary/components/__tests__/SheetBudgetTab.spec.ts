import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import SheetBudgetTab from '../SheetBudgetTab.vue';

interface BudgetCategory {
  key: string;
  label: string;
  spent: number;
  limit?: number;
  color?: string;
}

const categories: ReadonlyArray<BudgetCategory> = [
  { key: 'flight', label: 'Flights', spent: 500 },
  { key: 'lodging', label: 'Lodging', spent: 300, limit: 400 },
];

describe('SheetBudgetTab — currency prop', () => {
  it('flows the currency prop through all formatMoney call sites', () => {
    const wrapper = mount(SheetBudgetTab, {
      props: { spent: 800, limit: 1000, currency: 'JPY', categories },
    });
    const text = wrapper.text();
    expect(text).toMatch(/¥|JPY/);
    expect(text).not.toMatch(/\$|USD/);
  });

  it('defaults to USD when currency prop is omitted', () => {
    const wrapper = mount(SheetBudgetTab, {
      props: { spent: 100, limit: 200, categories },
    });
    expect(wrapper.text()).toMatch(/\$|USD/);
  });

  it('renders over-limit warning in the provided currency', () => {
    const wrapper = mount(SheetBudgetTab, {
      props: { spent: 1200, limit: 1000, currency: 'EUR', categories },
    });
    const warn = wrapper.find('.budget-tab__warn');
    expect(warn.exists()).toBe(true);
    expect(warn.text()).toMatch(/€|EUR/);
  });
});
