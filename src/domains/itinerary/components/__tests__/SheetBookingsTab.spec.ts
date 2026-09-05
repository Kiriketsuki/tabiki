import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SheetBookingsTab from '../SheetBookingsTab.vue'

interface SheetBookingRow {
  id: string
  type: string
  title: string
  meta?: string
  amount: number
  currency: string
  confirmed?: boolean
  dateLabel?: string
}

const rows: SheetBookingRow[] = [
  {
    id: 'b1',
    type: 'flight',
    title: 'SIN → CDG',
    amount: 1200,
    currency: 'EUR',
    confirmed: true,
  },
  {
    id: 'b2',
    type: 'lodging',
    title: 'Hotel Paris',
    amount: 800,
    currency: 'EUR',
  },
]

describe('SheetBookingsTab — currency prop', () => {
  it('renders running total and subtotals in the provided currency', () => {
    const wrapper = mount(SheetBookingsTab, {
      props: { bookings: rows, currency: 'EUR' },
    })
    const text = wrapper.text()
    expect(text).toMatch(/€|EUR/)
    expect(text).not.toMatch(/\$|USD/)
  })

  it('falls back to row currency when row has one, otherwise uses prop currency', () => {
    const mixed: SheetBookingRow[] = [
      {
        id: 'r1',
        type: 'flight',
        title: 'Trip A',
        amount: 500,
        currency: 'JPY',
      },
      { id: 'r2', type: 'lodging', title: 'Trip B', amount: 300, currency: '' },
    ]
    const wrapper = mount(SheetBookingsTab, {
      props: { bookings: mixed, currency: 'EUR' },
    })
    const text = wrapper.text()
    expect(text).toMatch(/¥|JPY/)
    expect(text).toMatch(/€|EUR/)
  })

  it('defaults to USD when currency prop is omitted', () => {
    const wrapper = mount(SheetBookingsTab, {
      props: { bookings: [{ ...rows[0], currency: '' }] },
    })
    expect(wrapper.text()).toMatch(/\$|USD/)
  })
})
