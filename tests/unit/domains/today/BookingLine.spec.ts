import { mount, RouterLinkStub } from '@vue/test-utils'
import { defineComponent, h, ref } from 'vue'
import { describe, expect, it } from 'vitest'
import type { PersistedBooking } from '@/domains/booking/models/persisted'
import BookingLine from '@/domains/today/components/BookingLine.vue'
import { providePlannerName } from '@/domains/sharing/planner-name'
import type { StopBooking } from '@/domains/today/stop-details'
import { provideTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'

function lineOf(
  isReadOnly: boolean,
  fields: object,
  code?: string,
  more: Partial<StopBooking> = {},
  plannerName = '',
) {
  const booking = {
    booking: { id: 'hotel', ...fields } as unknown as PersistedBooking,
    code,
    hasFile: false,
    more: 0,
    ...more,
  } as StopBooking
  const page = defineComponent({
    setup() {
      provideTripReadOnly(ref(isReadOnly))
      providePlannerName(ref(plannerName))
      return () => h(BookingLine, { booking, stopId: 'stop', slug: 'trip' })
    },
  })
  return mount(page, { global: { stubs: { RouterLink: RouterLinkStub } } })
}

describe('the booking line of a trip from a link', () => {
  it('names the planner when the code stays out, and has no link', () => {
    const line = lineOf(true, { has_code: true })
    expect(line.text()).toBe('Booked. Your planner has the code.')
    expect(line.findComponent(RouterLinkStub).exists()).toBe(false)
  })

  it.each<[string, object, string | undefined, string]>([
    [
      'a hidden code',
      { has_code: true, has_ticket: true },
      undefined,
      'Booked. Your planner has the code and the ticket.',
    ],
    [
      'no code',
      { has_ticket: true },
      undefined,
      'Booked. Your planner has the ticket.',
    ],
    [
      'a visible code',
      { has_ticket: true },
      'EXAMPLE1',
      'Your planner has the ticket.',
    ],
  ])('says that a ticket exists beside %s', (_, fields, code, words) => {
    expect(lineOf(true, fields, code).text()).toContain(words)
  })

  it('uses the name that the planner chose', () => {
    const both = { has_code: true, has_ticket: true }
    expect(lineOf(true, both, undefined, {}, 'Ana').text()).toBe(
      'Booked. Ana has the code and the ticket.',
    )
    expect(
      lineOf(true, { has_ticket: true }, 'EXAMPLE1', {}, 'Ana').text(),
    ).toContain('Ana has the ticket.')
    expect(lineOf(true, {}, undefined, {}, 'Ana').text()).toBe('Booked.')
  })

  it('does not promise a code that the planner never saved', () => {
    const line = lineOf(true, {})
    expect(line.text()).toBe('Booked.')
    expect(line.findComponent(RouterLinkStub).exists()).toBe(false)
  })

  it('shows a shared code', () => {
    expect(lineOf(true, {}, 'EXAMPLE1').text()).toContain('EXAMPLE1')
  })

  it('opens the booking for the planner', () => {
    const line = lineOf(false, {})
    expect(line.text()).toBe('Booked. Add the code or the ticket.')
    expect(line.findComponent(RouterLinkStub).exists()).toBe(true)
  })
})

describe('the ticket on the booking line', () => {
  const ticket = { id: 'file', filename: 'ticket.pdf' } as never
  const other = { id: 'other', filename: 'second.pdf' } as never

  it('stands below the code and its Copy button', async () => {
    const line = lineOf(false, {}, 'EXAMPLE1', {
      hasFile: true,
      tickets: [ticket],
    })
    expect(line.findAll('button').map((button) => button.text())).toEqual([
      'Copy',
      'Open the ticket',
    ])
    expect(line.get('.today-booking__code + button').text()).toBe('Copy')
    // The page opens the ticket, because this line goes away with its stop.
    await line.get('.today-booking__ticket').trigger('click')
    const [request] = line.getComponent(BookingLine).emitted('openTicket')![0]
    expect(request).toMatchObject({ ticket: { id: 'file' } })
  })

  it('leads to the files of the booking when there are two', () => {
    for (const code of ['EXAMPLE1', undefined]) {
      const line = lineOf(false, {}, code, {
        hasFile: true,
        tickets: [ticket, other],
      })
      expect(line.findAllComponents(RouterLinkStub)).toHaveLength(1)
      const link = line.getComponent(RouterLinkStub)
      expect(link.text()).toBe('Open the tickets (2)')
      expect(link.props('to')).toMatchObject({
        name: 'booking-detail',
        query: { from: 'today' },
      })
    }
  })

  it('leads to the booking beside a ticket without a code', () => {
    const line = lineOf(false, {}, undefined, {
      hasFile: true,
      tickets: [ticket],
    })
    expect(line.get('button').text()).toBe('Open the ticket')
    expect(line.findComponent(RouterLinkStub).text()).toBe('See the booking')
  })

  it('leads to the booking for a file that Tabiki cannot show', () => {
    const line = lineOf(false, {}, undefined, { hasFile: true })
    expect(line.find('button').exists()).toBe(false)
    expect(line.findComponent(RouterLinkStub).text()).toBe(
      'Booked. Open the file.',
    )
  })
})
