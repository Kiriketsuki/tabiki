import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import BookingFiles from '@/domains/booking/components/BookingFiles.vue'
import type { PersistedBookingAttachment } from '@/domains/booking/models/persisted'
import { BookingAttachmentRepository } from '@/domains/booking/repositories/BookingAttachmentRepository'
import { AttachmentService } from '@/domains/booking/services/AttachmentService'
import * as pdf from '@/domains/booking/services/pdf-ticket'
import * as viewer from '@/domains/booking/services/pdf-viewer'
import { useBookingStore } from '@/domains/booking/stores/booking-store'
import {
  prepareTickets,
  savedMarks,
} from '@/domains/booking/services/ticket-preparation'
import type { PreparationTools } from '@/domains/booking/services/ticket-preparation'
import { sampleDevice } from '@test/helpers/backup-device'

const file = (name: string): PersistedBookingAttachment => ({
  id: name,
  booking_id: 'booking',
  kind: 'document',
  filename: name,
  mime_type: name.endsWith('.pdf') ? 'application/pdf' : 'image/png',
  file_path: name,
  size_bytes: 1,
  created_at: '2027-01-01',
})

function tools(change: Partial<PreparationTools> = {}) {
  const ready = new Set<string>()
  const prepare = vi.fn(() => Promise.resolve(true))
  const marks = {
    has: ({ id }: PersistedBookingAttachment) => Promise.resolve(ready.has(id)),
    begin: () => Promise.resolve(true),
    add: ({ id }: PersistedBookingAttachment) =>
      Promise.resolve(void ready.add(id)),
  }
  return {
    ready,
    prepare,
    all: {
      tickets: () => Promise.resolve([file('a.pdf'), file('b.pdf')]),
      read: () => Promise.resolve(new Blob()),
      prepare,
      marks,
      freeMoment: () => Promise.resolve(),
      isOnline: () => true,
      ...change,
    } satisfies PreparationTools,
  }
}

describe('the preparation of the tickets', () => {
  it('prepares each PDF once, also after a second start', async () => {
    const { all, prepare, ready } = tools()
    await prepareTickets(all)
    await prepareTickets(all)
    expect(prepare).toHaveBeenCalledTimes(2)
    expect([...ready]).toEqual(['a.pdf', 'b.pdf'])
  })

  it('opens no photo', async () => {
    const { all, prepare } = tools({
      tickets: () => Promise.resolve([file('photo.png')]),
    })
    await prepareTickets(all)
    expect(prepare).not.toHaveBeenCalled()
  })

  it('waits for a free moment before each file', async () => {
    const order: string[] = []
    const { all } = tools({
      freeMoment: () => Promise.resolve(void order.push('wait')),
      prepare: () => Promise.resolve(order.push('ticket') > 0),
    })
    await prepareTickets(all)
    expect(order).toEqual(['wait', 'ticket', 'wait', 'ticket'])
  })

  it('stops when the signal goes', async () => {
    let signal = true
    const prepare = vi.fn(() => {
      signal = false
      return Promise.resolve(true)
    })
    const { all } = tools({ prepare, isOnline: () => signal })
    await prepareTickets(all)
    expect(prepare).toHaveBeenCalledOnce()
  })

  it('goes on after a ticket that fails, and tries that one again later', async () => {
    const prepare = vi
      .fn<(ticket: Blob) => Promise<boolean>>()
      .mockRejectedValueOnce(new Error('It has a password.'))
      .mockResolvedValue(true)
    const { all, ready } = tools({ prepare })
    await prepareTickets(all)
    expect([...ready]).toEqual(['b.pdf'])
    await prepareTickets(all)
    expect([...ready]).toEqual(['b.pdf', 'a.pdf'])
  })
})

describe('the trips whose tickets need this', () => {
  let phone: Awaited<ReturnType<typeof sampleDevice>>
  beforeEach(async () => {
    phone = await sampleDevice()
  })
  afterEach(() => phone.sql.close())

  // The sample trip runs from 10 to 16 May 2027 and has one PDF.
  it.each([
    ['15 days before the trip', '2027-04-25', '2027-05-09', undefined, 0],
    ['14 days before the trip', '2027-04-26', '2027-05-10', undefined, 1],
    ['the last day', '2027-05-16', '2027-05-30', undefined, 1],
    ['the day after', '2027-05-17', '2027-05-31', undefined, 0],
    ['any day, when it is open', '2027-12-01', '2027-12-15', 'open', 1],
  ])('%s', async (_name, from, until, open, count) => {
    const files = await new BookingAttachmentRepository(phone.db).findForTravel(
      from,
      until,
      open && 'portugal-sample',
    )
    expect(files).toHaveLength(count)
  })
})

describe('the marks of the ready tickets', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  function fakeCaches() {
    const stores = new Map<string, Map<string, Response>>()
    vi.stubGlobal('caches', {
      keys: () => Promise.resolve([...stores.keys()]),
      delete: (name: string) => Promise.resolve(stores.delete(name)),
      open: (name: string) => {
        const store = stores.get(name) ?? new Map<string, Response>()
        stores.set(name, store)
        return Promise.resolve({
          match: (key: string) => Promise.resolve(store.get(key)),
          put: (key: string, value: Response) =>
            Promise.resolve(void store.set(key, value)),
        })
      },
    })
    return stores
  }

  it('belong to one version of the viewer', async () => {
    const stores = fakeCaches()
    stores.set('tabiki-pdf', new Map())
    await savedMarks('1.0.0').add(file('a.pdf'))
    expect(await savedMarks('1.0.0').has(file('a.pdf'))).toBe(true)
    expect(await savedMarks('1.0.0').has(file('b.pdf'))).toBe(false)
    expect(await savedMarks('2.0.0').has(file('a.pdf'))).toBe(false)
    expect([...stores.keys()]).toEqual(['tabiki-pdf', 'tabiki-pdf-ready-2.0.0'])
  })

  it('waits for the viewer before counting a read on the booking page', async () => {
    fakeCaches()
    const ticket = file('ticket.pdf')
    const pinia = createPinia()
    vi.spyOn(useBookingStore(pinia), 'getAttachments').mockReturnValue([ticket])
    vi.spyOn(viewer, 'keepViewer')
      .mockRejectedValueOnce(new viewer.ViewerMissingError())
      .mockRejectedValueOnce(new viewer.ViewerMissingError())
      .mockResolvedValue(true)
    vi.spyOn(pdf, 'prepareTicket').mockImplementation(() => viewer.keepViewer())
    const read = vi
      .spyOn(AttachmentService.prototype, 'readAttachment')
      .mockResolvedValue(new Blob())
    const page = mount(BookingFiles, {
      props: {
        bookingId: ticket.booking_id,
        ensureBooking: () => Promise.resolve(ticket.booking_id),
      },
      global: { plugins: [pinia] },
    })
    try {
      await flushPromises()
      expect(page.text()).toContain(viewer.VIEWER_NEEDS_SIGNAL)
      window.dispatchEvent(new Event('online'))
      await flushPromises()
      expect(page.text()).toContain(viewer.VIEWER_NEEDS_SIGNAL)
      expect(read).not.toHaveBeenCalled()
      window.dispatchEvent(new Event('online'))
      await vi.waitFor(() =>
        expect(page.text()).toContain('Ready for offline use.'),
      )
      expect(read).toHaveBeenCalledExactlyOnceWith(ticket.file_path)
      expect(await savedMarks().has(ticket)).toBe(true)
    } finally {
      page.unmount()
    }
  })

  it('counts a start even when the first read never finishes', async () => {
    fakeCaches()
    const ticket = file('a.pdf')
    let finish!: (blob: Blob) => void
    const interrupted = new Promise<Blob>((resolve) => {
      finish = resolve
    })
    const read = vi
      .fn(() => Promise.resolve(new Blob()))
      .mockReturnValueOnce(interrupted)
    const { all } = tools({
      tickets: () => Promise.resolve([ticket]),
      read,
      prepare: () => Promise.resolve(false),
    })
    const run = () => prepareTickets({ ...all, marks: savedMarks() })
    const first = run()
    try {
      await vi.waitFor(() => expect(read).toHaveBeenCalledOnce())
      await run()
      await run()
      expect(read).toHaveBeenCalledTimes(2)
      expect(await savedMarks().has(ticket)).toBe(false)
    } finally {
      finish(new Blob())
      await first
    }
  })

  it('keeps a count per ticket, size and viewer, only when online', async () => {
    fakeCaches()
    const read = vi.fn((name: string) =>
      name === 'a.pdf'
        ? Promise.reject(new Error())
        : Promise.resolve(new Blob()),
    )
    const { all } = tools({ read })
    const run = (online = true) =>
      prepareTickets({ ...all, marks: savedMarks(), isOnline: () => online })
    await run(false)
    await run()
    await run()
    await run()
    expect(read.mock.calls.flat()).toEqual(['a.pdf', 'b.pdf', 'a.pdf'])
    expect(await savedMarks().has(file('b.pdf'))).toBe(true)
    const bigger = { ...file('a.pdf'), size_bytes: 2 }
    const check = (ticket: PersistedBookingAttachment, viewer?: string) =>
      prepareTickets({
        ...all,
        tickets: () => Promise.resolve([ticket]),
        marks: savedMarks(viewer),
      })
    await check(bigger)
    expect(read).toHaveBeenCalledTimes(4)
    await check(file('a.pdf'), 'new')
    expect(read).toHaveBeenCalledTimes(5)
  })
})
