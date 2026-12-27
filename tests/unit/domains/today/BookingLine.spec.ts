import { mount, RouterLinkStub } from '@vue/test-utils'
import { defineComponent, h, ref } from 'vue'
import { describe, expect, it } from 'vitest'
import type { PersistedBooking } from '@/domains/booking/models/persisted'
import BookingLine from '@/domains/today/components/BookingLine.vue'
import type { StopBooking } from '@/domains/today/stop-details'
import { provideTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'

function lineOf(isReadOnly: boolean, fields: object, code?: string) {
  const booking = {
    booking: { id: 'hotel', ...fields } as unknown as PersistedBooking,
    code,
    hasFile: false,
    more: 0,
  } as StopBooking
  const page = defineComponent({
    setup() {
      provideTripReadOnly(ref(isReadOnly))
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
