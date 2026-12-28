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
  status: 'pending' | 'confirmed' | 'cancelled'
  dateLabel?: string
}

const rows: SheetBookingRow[] = [
  {
    id: 'b1',
    type: 'flight',
    title: 'SIN → CDG',
    amount: 1200,
    currency: 'EUR',
    status: 'confirmed',
  },
  {
    id: 'b2',
    type: 'hotel',
    title: 'Hotel Paris',
    amount: 800,
    currency: 'EUR',
    status: 'pending',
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
        status: 'pending',
      },
      {
        id: 'r2',
        type: 'hotel',
        title: 'Trip B',
        amount: 300,
        currency: '',
        status: 'pending',
      },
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

describe('SheetBookingsTab words', () => {
  it('names each kind of booking and its state', () => {
    const wrapper = mount(SheetBookingsTab, {
      props: {
        bookings: (
          [
            ['generic', 'pending'],
            ['restaurant', 'cancelled'],
            ['hotel', 'confirmed'],
          ] as const
        ).map(([type, status]) => ({ ...rows[0], id: type, type, status })),
      },
    })
    expect(wrapper.findAll('h3').map((head) => head.text())).toEqual([
      'Hotels',
      'Restaurants',
      'Other',
    ])
    expect(
      wrapper.findAll('.bookings-tab__chip').map((chip) => chip.text()),
    ).toEqual(['Confirmed', 'Cancelled', 'Not confirmed'])
    expect(wrapper.text()).toContain('3 bookings')
  })
})

describe('SheetBookingsTab totals', () => {
  const money = (amount: number, currency: string, digits = 0) =>
    new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(amount)
  const costs = (...prices: readonly [number, string][]) =>
    prices.map(([amount, currency], index) => ({
      ...rows[0],
      id: `c${index}`,
      amount,
      currency,
    }))

  const show = (bookings: SheetBookingRow[]) => {
    const wrapper = mount(SheetBookingsTab, {
      props: { bookings, currency: 'SGD' },
    })
    return {
      total: wrapper.find('.bookings-tab__total-amount'),
      groups: wrapper
        .findAll('.bookings-tab__group-head')
        .map((head) => head.text()),
      text: wrapper.text(),
    }
  }

  it('shows the total in the currency of the bookings, not of the trip', () => {
    const { total, groups, text } = show(rows)
    expect(total.text()).toBe(money(2000, 'EUR'))
    // One booking has its price on its row, so its group says no sum.
    expect(groups).toEqual(['Flights', 'Hotels'])
    expect(text).not.toContain(money(2000, 'SGD'))
  })

  it('shows one amount for each currency', () => {
    const { total, groups } = show([
      ...rows,
      {
        id: 'b3',
        type: 'hotel',
        title: 'Hotel Kyoto',
        amount: 50000,
        currency: 'JPY',
        status: 'pending',
      },
    ])
    const yen = money(50000, 'JPY')
    expect(total.text()).toBe(`${money(2000, 'EUR')} + ${yen}`)
    expect(groups).toEqual(['Flights', `Hotels${money(800, 'EUR')} + ${yen}`])
  })

  it('counts a currency in small letters or with spaces as the same currency', () => {
    const { total } = show(costs([240, 'EUR'], [480, ' eur '], [220, 'EUR']))
    expect(total.text()).toBe(money(940, 'EUR'))
  })

  it('shows the cents when there are some', () => {
    const cents = show(costs([0.24, 'EUR'], [0.24, 'EUR'], [0.01, 'EUR']))
    expect(cents.total.text()).toBe(money(0.49, 'EUR', 2))

    const refund = show(costs([240, 'EUR'], [-240.05, 'EUR']))
    expect(refund.total.text()).toBe(money(-0.05, 'EUR', 2))

    const nothing = show(costs([0.3, 'EUR'], [-0.1, 'EUR'], [-0.2, 'EUR']))
    expect(nothing.total.text()).toBe(money(0, 'EUR'))
  })

  it('shows zero in the currency of the trip without a cost', () => {
    const zero = money(0, 'SGD')
    // A trip without a booking says no sum, in no currency.
    expect(show([]).total.exists()).toBe(false)
    expect(show([]).text).not.toContain('0 bookings')

    const free = show([{ ...rows[0], amount: 0 }])
    expect(free.total.text()).toBe(zero)
    expect(free.groups).toEqual(['Flights'])
  })
})

describe('SheetBookingsTab rows', () => {
  it('keeps the price beside the name and the stamp on the second line', () => {
    const wrapper = mount(SheetBookingsTab, {
      props: { bookings: [rows[0]], currency: 'EUR' },
    })
    const [first, second] = wrapper.findAll('.bookings-tab__line')

    expect(first.text()).toContain('SIN → CDG')
    expect(first.text()).toContain('1,200')
    expect(first.find('.bookings-tab__chip').exists()).toBe(false)
    expect(second.find('.bookings-tab__chip').text()).toBe('Confirmed')
  })
})

describe('SheetBookingsTab a booking without a price', () => {
  it('shows no price of zero', () => {
    const wrapper = mount(SheetBookingsTab, {
      props: { bookings: [{ ...rows[0], amount: 0 }], currency: 'EUR' },
    })

    expect(wrapper.get('.bookings-tab__line').text()).toBe('SIN → CDG')
  })
})
