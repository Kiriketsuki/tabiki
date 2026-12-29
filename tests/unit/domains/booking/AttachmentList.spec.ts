import { afterEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import AttachmentList from '@/domains/booking/components/AttachmentList.vue'
import { AttachmentService } from '@/domains/booking/services/AttachmentService'
import type { PersistedBookingAttachment } from '@/domains/booking/models/persisted'
import { reportLog } from '@/shared/report-log'

const ticket: PersistedBookingAttachment = {
  id: 'file',
  booking_id: 'sample-flight-out',
  kind: 'document',
  filename: 'ticket.pdf',
  mime_type: 'application/pdf',
  file_path: 'flight/ticket.pdf',
  thumbnail_path: 'flight/thumb.png',
  size_bytes: 5 * 1024 * 1024,
  created_at: '2027-01-01',
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.removeItem('tabiki:report')
})

it('reads none of 20 tickets until a tap, then reads only that ticket', async () => {
  const read = vi
    .spyOn(AttachmentService.prototype, 'readAttachment')
    .mockRejectedValue(new Error('Missing'))
  const attachments = Array.from({ length: 20 }, (_, i) => ({
    ...ticket,
    id: String(i),
    filename: `ticket-${i}.pdf`,
    file_path: `flight/${i}.pdf`,
  }))
  const wrapper = mount(AttachmentList, { props: { attachments } })
  await flushPromises()
  expect(read).not.toHaveBeenCalled()
  expect(reportLog()?.faults).toEqual([])
  await wrapper.get('[aria-label="Open ticket-13.pdf"]').trigger('click')
  await flushPromises()
  expect(read).toHaveBeenCalledExactlyOnceWith('flight/13.pdf')
  expect(wrapper.get('[role=alert]').text()).toBe('This file is missing')
  expect(reportLog()?.faults.map(({ code }) => code)).toEqual(['ticket'])
  wrapper.unmount()
})

it('keeps the thumbnail only while the photo is visible', async () => {
  let visible: (show: boolean) => void
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        visible = (show) => callback([{ isIntersecting: show }])
      }
      observe() {}
      disconnect() {}
    },
  )
  const preview = vi
    .spyOn(AttachmentService.prototype, 'createObjectUrl')
    .mockResolvedValue('blob:thumb')
  const revoke = vi
    .spyOn(AttachmentService.prototype, 'revokeObjectUrl')
    .mockImplementation(() => {})
  const wrapper = mount(AttachmentList, {
    props: {
      attachments: [
        {
          ...ticket,
          kind: 'photo',
          filename: 'lisbon.png',
          mime_type: 'image/png',
          file_path: 'flight/lisbon.png',
        },
      ],
    },
  })
  await flushPromises()
  expect(preview).not.toHaveBeenCalled()
  visible!(true)
  await flushPromises()
  expect(preview).toHaveBeenCalledExactlyOnceWith('flight/thumb.png')
  expect(wrapper.get('img').attributes('src')).toBe('blob:thumb')
  visible!(false)
  await flushPromises()
  expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:thumb')
  expect(wrapper.find('img').exists()).toBe(false)
  wrapper.unmount()
})

it('asks before it deletes a file, and the safe answer has the focus', async () => {
  const wrapper = mount(AttachmentList, {
    props: { attachments: [ticket] },
    attachTo: document.body,
  })
  const press = (label: string) =>
    wrapper
      .findAll('button')
      .find((button) => button.text() === label)!
      .trigger('click')

  await press('Delete')
  expect(wrapper.text()).toContain('Delete ticket.pdf?')
  expect(document.activeElement?.textContent).toContain('Keep file')
  expect(wrapper.emitted('delete')).toBeUndefined()

  await press('Keep file')
  await flushPromises()
  expect(wrapper.text()).not.toContain('Delete ticket.pdf?')
  expect(document.activeElement?.textContent).toContain('Delete')

  // The second tap of a double tap can land on this answer.
  vi.useFakeTimers()
  await press('Delete')
  await press('Delete file')
  expect(wrapper.emitted('delete')).toBeUndefined()
  await vi.advanceTimersByTimeAsync(500)
  await press('Delete file')
  expect(wrapper.emitted('delete')).toEqual([['file']])
  vi.useRealTimers()
  wrapper.unmount()
})
