import { Blob, File } from 'node:buffer'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import RecoveryActions from '@/app/components/RecoveryActions.vue'
import AttachmentList from '@/domains/booking/components/AttachmentList.vue'
import { AttachmentService } from '@/domains/booking/services/AttachmentService'
import type { PersistedBookingAttachment } from '@/domains/booking/models/persisted'
import TicketDialog from '@/domains/today/components/TicketDialog.vue'
import DeleteTripPanel from '@/domains/trip/components/DeleteTripPanel.vue'
import type { FullTrip } from '@/domains/trip/models/persisted'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { BackupService } from '@/domains/trip-data/services/backup-service'
import { makeMockAdapter } from '@test/helpers/makeMockAdapter'

const phone = vi.hoisted(() => ({
  beginExport: vi.fn(),
  appendExport: vi.fn(),
  saveExport: vi.fn(),
  discardExport: vi.fn(),
}))
vi.mock('@capacitor/core', () => ({ registerPlugin: () => phone }))

const trip = {
  trip: { id: 'sample', name: 'Portugal' },
  days: [],
  items: [],
} as unknown as FullTrip
const ticket: PersistedBookingAttachment = {
  id: 'ticket',
  kind: 'document',
  filename: 'ticket.pdf',
  mime_type: 'application/pdf',
  file_path: 'flight/ticket.pdf',
  booking_id: 'sample-flight-out',
  size_bytes: 4,
  created_at: '2027-01-01',
}
const global = () => ({
  plugins: [createPinia()],
  provide: { [DB_KEY as symbol]: makeMockAdapter() },
  stubs: {
    Dialog: { template: '<section><slot /></section>' },
    DialogPanel: { template: '<div><slot /></div>' },
    DialogTitle: { template: '<h2><slot /></h2>' },
    PdfTicket: true,
    DeleteAllTrips: true,
    TestDay: true,
  },
})

beforeEach(() => {
  vi.stubGlobal('File', File)
  vi.stubGlobal(
    'URL',
    Object.assign(class extends URL {}, {
      createObjectURL: () => 'blob:sample',
    }),
  )
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  vi.stubGlobal('Capacitor', { isNativePlatform: () => true })
  vi.spyOn(BackupService.prototype, 'create').mockResolvedValue(
    new Uint8Array([1]),
  )
  vi.spyOn(BackupService.prototype, 'createForTrip').mockResolvedValue(
    new Uint8Array([1]),
  )
  vi.spyOn(AttachmentService.prototype, 'readAttachment').mockResolvedValue(
    new Blob(['%PDF']) as unknown as globalThis.Blob,
  )
  phone.discardExport.mockResolvedValue(undefined)
})

afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})

it.each([
  ['saved', 'You saved the backup in the folder you chose.'],
  ['cancelled', 'No backup was saved.'],
  ['full', 'Free some space'],
  ['left', 'Check the folder you chose. The file may be incomplete.'],
  ['old', 'Choose a new name'],
  ['private', 'Tabiki could not remove its private copy'],
  ['failed', 'Tabiki could not save'],
])('explains %s without the app frame', async (answer, message) => {
  if (answer === 'left')
    phone.saveExport.mockRejectedValue({ code: 'INCOMPLETE' })
  else if (answer === 'old')
    phone.saveExport.mockRejectedValue({ code: 'NEW_NAME' })
  else if (answer === 'private')
    phone.discardExport.mockRejectedValue({ code: 'CLEANUP' })
  else if (answer === 'full')
    phone.beginExport.mockRejectedValue({ code: 'NO_SPACE' })
  else if (answer === 'failed')
    phone.saveExport.mockRejectedValue(new Error('broken'))
  else phone.saveExport.mockResolvedValue({ result: answer })
  const wrapper = mount(RecoveryActions, {
    props: { working: false },
    global: global(),
  })
  await wrapper.get('button').trigger('click')
  await vi.waitFor(() => expect(wrapper.text()).toContain(message))
  expect(wrapper.text()).not.toContain('Check your downloads')
  expect(wrapper.text()).not.toContain('Delete the incomplete file')
  expect(wrapper.text()).not.toContain('broken')
  expect(!!localStorage.getItem('tabiki.lastBackup')).toBe(answer === 'saved')
  expect(wrapper.get('button').attributes('disabled')).toBeUndefined()
  wrapper.unmount()
})

it.each(['cancelled', 'failed', 'saved'])(
  'keeps the question and both choices after Back up first returns %s',
  async (answer) => {
    if (answer === 'failed')
      phone.saveExport.mockRejectedValue(new Error('broken'))
    else phone.saveExport.mockResolvedValue({ result: answer })
    const wrapper = mount(DeleteTripPanel, {
      props: { trip } as never,
      global: global(),
    })
    const button = (title: string) =>
      wrapper.findAll('button').find((b) => b.text() === title)!
    await button('Back up first').trigger('click')
    expect(button('Delete trip').attributes('disabled')).toBeDefined()
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain(
        answer === 'saved'
          ? 'You saved the backup in the folder you chose.'
          : answer === 'cancelled'
            ? 'No backup was saved. Your trip is still here.'
            : 'Tabiki could not back up the whole trip.',
      )
      expect(button('Delete trip').attributes('disabled')).toBeUndefined()
    })
    expect(button('Keep trip').attributes('disabled')).toBeUndefined()
    expect(wrapper.emitted('deleted')).toBeUndefined()
    expect(localStorage.getItem('tabiki.lastBackup')).toBeNull()
    wrapper.unmount()
  },
)

it.each(['Today', 'booking', 'other file'])(
  'gives the phone the name and type for the ticket on %s',
  async (page) => {
    const file =
      page === 'other file'
        ? { ...ticket, filename: 'ticket.txt', mime_type: 'text/plain' }
        : ticket
    const wrapper =
      page === 'Today'
        ? mount(TicketDialog, { props: { ticket: file }, global: global() })
        : mount(AttachmentList, {
            props: { attachments: [file] },
            global: global(),
          })
    await flushPromises()
    if (page === 'booking')
      await wrapper.get('[aria-label="Open ticket.pdf"]').trigger('click')
    await flushPromises()
    const save = () =>
      wrapper.get('[aria-label="Download ' + file.filename + '"]')
    for (const result of ['cancelled', 'full', 'saved']) {
      if (result === 'full')
        phone.saveExport.mockRejectedValueOnce({ code: 'NO_SPACE' })
      else phone.saveExport.mockResolvedValueOnce({ result })
      await save().trigger('click')
      await vi.waitFor(() =>
        expect(wrapper.text()).toContain(
          result === 'saved'
            ? 'You saved the file in the folder you chose.'
            : result === 'cancelled'
              ? 'No file was saved.'
              : 'Free some space',
        ),
      )
      expect(wrapper.text()).not.toContain('This file is missing')
      expect(phone.beginExport).toHaveBeenCalledWith(
        expect.objectContaining({
          name: file.filename,
          type: file.mime_type,
          size: file.size_bytes,
        }),
      )
    }
    expect(phone.saveExport).toHaveBeenCalledTimes(3)
    expect(phone.discardExport).toHaveBeenCalledTimes(3)
    wrapper.unmount()
  },
)
