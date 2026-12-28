import { mount, flushPromises } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import type { AppCopy } from '@/app/app-copy'
import { AttachmentService } from '@/domains/booking/services/AttachmentService'
import type { FullTrip } from '@/domains/trip/models/persisted'
import { clock } from '@/shared/clock'
import { prepareTicket } from '@/domains/booking/services/pdf-ticket'
import { useMapCoreStore } from '../../stores/use-map-core'
import { restoreMap, saveMap } from '../../services/saved-map'
import TripMapSave from '../TripMapSave.vue'

const appCopy = ref<AppCopy>('saved')
vi.mock('@/app/app-copy', () => ({
  get appCopy() {
    return appCopy
  },
}))
vi.mock('../../services/saved-map', () => ({
  restoreMap: vi.fn(),
  saveMap: vi.fn(),
}))
vi.mock('@/domains/booking/services/pdf-ticket', () => ({
  prepareTicket: vi.fn(() => Promise.resolve(true)),
}))
const sample = {
  trip: {
    id: 'portugal-sample',
    name: 'Portugal Sample',
    start_date: '2027-05-10',
    end_date: '2027-05-16',
    updated_at: '2027-04-22T13:18:00Z',
  },
  destinations: [{ name: 'Lisbon', lat: 38.7223, lng: -9.1393 }],
  days: [{ id: 'day' }],
  items: [
    { id: 'stop', day_id: 'day', location: { lat: 38.7223, lng: -9.1393 } },
  ],
  bookings: [{ id: 'booking' }],
  booking_attachments: [
    {
      booking_id: 'booking',
      filename: 'ticket.pdf',
      file_path: 'flight/ticket.pdf',
      size_bytes: 1,
    },
  ],
} as unknown as FullTrip
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn()
  vi.spyOn(clock, 'now').mockReturnValue(new Date(2027, 3, 26))
  vi.mocked(restoreMap).mockResolvedValue(null)
  vi.mocked(prepareTicket).mockResolvedValue(true)
  appCopy.value = 'saved'
})
afterEach(() => {
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
  vi.restoreAllMocks()
  vi.clearAllMocks()
})
function answerWithMap(): void {
  vi.mocked(saveMap).mockImplementation((trip, area) =>
    Promise.resolve({
      trip,
      ...area,
      cache: 'copy',
      version: '20261220_080001_pt',
      styleVersion: 1,
      metadataBytes: 0,
      lengths: area.tiles.map(() => 2),
      storageBytes: area.tiles.length * 2,
      savedAt: '2027-04-26T16:44:00Z',
      persistent: true,
    }),
  )
}
async function mountTrip() {
  const wrapper = mount(TripMapSave, {
    props: { trip: sample },
    global: { plugins: [createPinia()], stubs: { teleport: true } },
  })
  await flushPromises()
  return wrapper
}

function openAgain(w: Awaited<ReturnType<typeof mountTrip>>) {
  // Plain tsc cannot see what a component exposes, so the test names it.
  const { open } = w.vm as unknown as { open: () => Promise<void> }
  return open()
}
it.each([
  ['2027-04-25', false],
  ['2027-04-26', true],
  ['2027-05-10', true],
  ['2027-05-11', true],
  ['2027-05-16', true],
  ['2027-05-17', false],
] as const)(
  'offers a reminder on %s from two weeks before departure through the last day',
  async (day, visible) => {
    vi.spyOn(clock, 'now').mockReturnValue(new Date(day + 'T12:00:00'))
    const w = await mountTrip()
    expect(w.find('button.reminder').exists()).toBe(visible)
    expect(saveMap).not.toHaveBeenCalled()
    w.unmount()
  },
)
it('puts its line below the map and waits for that place', async () => {
  const space = document.createElement('div')
  const wrapper = mount(TripMapSave, {
    props: { trip: sample, space: null as HTMLElement | null },
    global: { plugins: [createPinia()] },
  })
  await flushPromises()
  expect(wrapper.find('.reminder').exists()).toBe(false)
  await wrapper.setProps({ space })
  expect(space.querySelector('.reminder')?.textContent).toContain(
    'Save the map for use without a signal',
  )
  // A reader must be able to follow this line before the signal goes.
  const line = space.querySelector('[role="status"]')
  expect(line?.textContent).toBe('')
  const core = useMapCoreStore()
  core.isOnline = false
  await flushPromises()
  expect(space.querySelector('[role="status"]')).toBe(line)
  expect(line?.textContent).toContain('Your stops stay on the map')
  core.isOnline = true
  await flushPromises()
  expect(line?.textContent).toBe('')
  expect(space.querySelectorAll('[role="status"]')).toHaveLength(1)
  wrapper.unmount()
})
it('checks included files on each open and keeps both save times when one goes missing', async () => {
  const read = vi
    .spyOn(AttachmentService.prototype, 'readAttachment')
    .mockResolvedValueOnce(
      Object.assign(new Blob(['x']), {
        arrayBuffer: () => Promise.resolve(new ArrayBuffer(1)),
      }),
    )
    .mockRejectedValueOnce(new Error('gone'))
  answerWithMap()
  const w = await mountTrip()
  await w.get('.reminder').trigger('click')
  await w.get('button.primary').trigger('click')
  await flushPromises()
  expect(read).toHaveBeenCalledWith('flight/ticket.pdf')
  await vi.waitFor(() => expect(w.text()).toContain('Ready for flight mode'))
  const times = () =>
    w.findAll('time').map((time) => time.attributes('datetime'))
  expect(times()).toEqual(['2027-04-26T16:44:00Z', sample.trip.updated_at])
  vi.mocked(restoreMap).mockResolvedValueOnce(w.vm.map ?? null)
  await openAgain(w)
  expect(w.text()).toContain('ticket.pdf')
  expect(w.text()).not.toContain('Ready for flight mode')
  expect(times()).toEqual(['2027-04-26T16:44:00Z', sample.trip.updated_at])
  expect(saveMap).toHaveBeenCalledOnce()
  await w.setProps({
    trip: { ...sample, trip: { ...sample.trip, updated_at: 'invalid' } },
  })
  expect(w.text()).toContain('Tabiki does not know when you saved it.')
  expect(times()).toEqual(['2027-04-26T16:44:00Z'])
  w.unmount()
})

const ticket = () =>
  Object.assign(new Blob(['x']), {
    arrayBuffer: () => Promise.resolve(new ArrayBuffer(1)),
  })

async function panelWithFailedTicket() {
  const read = vi
    .spyOn(AttachmentService.prototype, 'readAttachment')
    .mockResolvedValue(ticket())
  vi.mocked(prepareTicket).mockResolvedValueOnce(false)
  answerWithMap()
  const w = await mountTrip()
  await w.get('.reminder').trigger('click')
  await w.get('button.primary').trigger('click')
  await vi.waitFor(() =>
    expect(w.text()).toContain(
      'These tickets may show an empty page without a signal: ticket.pdf.',
    ),
  )
  expect(w.text()).not.toContain('Ready for flight mode')
  return { w, read }
}

async function reconnect() {
  const core = useMapCoreStore()
  core.isOnline = false
  await flushPromises()
  core.isOnline = true
  await flushPromises()
}

it('names a ticket without its font maps, and checks again when the signal is back', async () => {
  const { w, read } = await panelWithFailedTicket()
  await reconnect()
  await vi.waitFor(() => expect(w.text()).toContain('Ready for flight mode'))
  expect(w.text()).not.toContain('empty page')
  expect(read).toHaveBeenCalledTimes(2)
  expect(prepareTicket).toHaveBeenCalledTimes(2)
  w.unmount()
})

it('leaves a failed ticket alone after the map window closes', async () => {
  const { w, read } = await panelWithFailedTicket()
  await w.get('[aria-label="Close"]').trigger('click')
  expect(w.find('dialog').exists()).toBe(false)
  for (let i = 0; i < 3; i++) await reconnect()
  expect(read).toHaveBeenCalledOnce()
  expect(prepareTicket).toHaveBeenCalledOnce()
  w.unmount()
})

it('tries a failing ticket once more per open window', async () => {
  const { w, read } = await panelWithFailedTicket()
  vi.mocked(prepareTicket).mockResolvedValue(false)
  for (let i = 0; i < 3; i++) {
    await reconnect()
    await vi.waitFor(() => expect(w.text()).toContain('empty page'))
  }
  expect(read).toHaveBeenCalledTimes(2)
  expect(prepareTicket).toHaveBeenCalledTimes(2)
  await w.get('[aria-label="Close"]').trigger('click')
  vi.mocked(restoreMap).mockResolvedValueOnce(w.vm.map ?? null)
  await openAgain(w)
  expect(read).toHaveBeenCalledTimes(3)
  await reconnect()
  await vi.waitFor(() => expect(prepareTicket).toHaveBeenCalledTimes(4))
  w.unmount()
})

it('checks the files when a ticket changes but leaves them alone for other edits', async () => {
  const { w, read } = await panelWithFailedTicket()
  const [file] = sample.booking_attachments!
  for (let i = 0; i < 3; i++) {
    await w.setProps({
      trip: {
        ...sample,
        trip: { ...sample.trip, name: `Portugal ${i}` },
        booking_attachments: [{ ...file }],
      },
    })
    await flushPromises()
  }
  expect(read).toHaveBeenCalledOnce()
  expect(prepareTicket).toHaveBeenCalledOnce()
  await w.setProps({
    trip: {
      ...sample,
      booking_attachments: [{ ...file, file_path: 'flight/new.pdf' }],
    },
  })
  await vi.waitFor(() => expect(w.text()).toContain('Ready for flight mode'))
  expect(read).toHaveBeenLastCalledWith('flight/new.pdf')
  w.unmount()
})

const pendingMap = () =>
  Promise.withResolvers<Awaited<ReturnType<typeof restoreMap>>>()

it('leaves tickets alone when the map check ends after the page closes', async () => {
  const { w, read } = await panelWithFailedTicket()
  await w.get('[aria-label="Close"]').trigger('click')
  const saved = w.vm.map ?? null
  const pending = pendingMap()
  vi.mocked(restoreMap).mockReturnValueOnce(pending.promise)
  const opened = openAgain(w)
  expect(restoreMap).toHaveBeenLastCalledWith('portugal-sample', 'bodies')
  w.unmount()
  pending.resolve(saved)
  await opened
  expect(read).toHaveBeenCalledOnce()
  expect(prepareTicket).toHaveBeenCalledOnce()
})

it.each([
  { first: 'older', change: false },
  { first: 'newer', change: false },
  { first: 'older', change: true },
  { first: 'newer', change: true },
])(
  'checks tickets once on a quick reopen, $first map first, file change $change',
  async ({ first, change }) => {
    const { w, read } = await panelWithFailedTicket()
    const close = () => w.get('[aria-label="Close"]').trigger('click')
    const saved = w.vm.map ?? null
    await close()
    read.mockClear()
    vi.mocked(prepareTicket).mockClear()

    const older = pendingMap()
    const newer = pendingMap()
    vi.mocked(restoreMap)
      .mockReturnValueOnce(older.promise)
      .mockReturnValueOnce(newer.promise)
    const oldOpen = openAgain(w)
    await flushPromises()
    await close()
    const newOpen = openAgain(w)
    if (change) {
      const [file] = sample.booking_attachments!
      await w.setProps({
        trip: {
          ...sample,
          booking_attachments: [{ ...file, file_path: 'new.pdf' }],
        },
      })
    }

    const checks = [
      [older, oldOpen],
      [newer, newOpen],
    ] as const
    for (const [map, done] of first === 'older'
      ? checks
      : [...checks].reverse()) {
      map.resolve(saved)
      await done
    }
    await vi.waitFor(() => expect(w.text()).toContain('Ready for flight mode'))
    expect(read).toHaveBeenCalledOnce()
    expect(read).toHaveBeenCalledWith(change ? 'new.pdf' : 'flight/ticket.pdf')
    expect(prepareTicket).toHaveBeenCalledOnce()
    w.unmount()
  },
)

it('does not start work on a ticket that finishes loading after the window closes', async () => {
  const file = Promise.withResolvers<Blob>()
  const read = vi
    .spyOn(AttachmentService.prototype, 'readAttachment')
    .mockReturnValue(file.promise)
  answerWithMap()
  const w = await mountTrip()
  await w.get('.reminder').trigger('click')
  await w.get('button.primary').trigger('click')
  await vi.waitFor(() => expect(read).toHaveBeenCalledOnce())
  await w.get('[aria-label="Close"]').trigger('click')
  file.resolve(ticket())
  await flushPromises()
  await vi.dynamicImportSettled()
  expect(prepareTicket).not.toHaveBeenCalled()
  w.unmount()
})

it('cancels the active save and allows a retry without another request', async () => {
  vi.mocked(saveMap).mockImplementationOnce(
    (_trip, _area, options) =>
      new Promise((_resolve, reject) => {
        const signal = options!.signal!
        signal.addEventListener('abort', () =>
          reject(new DOMException('Cancelled', 'AbortError')),
        )
      }),
  )
  const w = await mountTrip()
  await w.get('.reminder').trigger('click')
  await w.get('button.primary').trigger('click')
  await w.get('footer button').trigger('click')
  await flushPromises()
  expect(w.text()).toContain('Save cancelled')
  expect(w.get('button.primary').text()).toBe('Save map')
  expect(saveMap).toHaveBeenCalledOnce()
  w.unmount()
})

it.each([
  ['saving', 'Tabiki saves itself on this device. Keep it open'],
  ['none', 'This browser cannot keep Tabiki for use without a signal.'],
] as const)(
  'does not say ready when the copy of the app is %s, and does so later',
  async (copy, text) => {
    vi.spyOn(AttachmentService.prototype, 'readAttachment').mockResolvedValue(
      Object.assign(new Blob(['x']), {
        arrayBuffer: () => Promise.resolve(new ArrayBuffer(1)),
      }),
    )
    appCopy.value = copy
    answerWithMap()
    const w = await mountTrip()
    await w.get('.reminder').trigger('click')
    await w.get('button.primary').trigger('click')
    await vi.waitFor(() => expect(w.text()).toContain(text))
    expect(w.text()).toContain('Map saved')
    expect(w.text()).not.toContain('Ready for flight mode')

    appCopy.value = 'saved'
    await vi.waitFor(() => expect(w.text()).toContain('Ready for flight mode'))
    expect(w.text()).not.toContain(text)
    w.unmount()
  },
)
