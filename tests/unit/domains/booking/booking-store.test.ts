import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  createBookingStore,
  type BookingStoreApi,
} from '@/domains/booking/stores/booking-store'
import type { BookingService } from '@/domains/booking/services/BookingService'
import { PlainError } from '@/domains/trip-data/services/plain-error'

const SAVE = 'Tabiki could not save the booking. Try again.'
let log: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  setActivePinia(createPinia())
  log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
})
afterEach(() => vi.restoreAllMocks())

const failing = (failure: Error) =>
  createBookingStore({
    service: new Proxy({} as BookingService, {
      get: () => () => Promise.reject(failure),
    }),
  })

it.each<[string, (store: BookingStoreApi) => Promise<unknown>, string]>([
  ['create', (store) => store.createBooking({} as never), SAVE],
  ['update', (store) => store.updateBooking({} as never), SAVE],
  [
    'delete',
    (store) => store.deleteBooking('b1'),
    'Tabiki could not delete the booking. Try again.',
  ],
  [
    'change the stops',
    (store) => store.replaceLinkedItems('b1', []),
    'Tabiki could not change the stops of this booking. Try again.',
  ],
  [
    'delete a file',
    (store) => store.deleteAttachment('a1'),
    'Tabiki could not delete the file. Try again.',
  ],
])('hides the technical reason: %s', async (_name, act, text) => {
  const failure = new Error('SQLITE_CONSTRAINT: bookings.id')
  const store = failing(failure)

  await expect(act(store)).rejects.toThrow(failure)

  expect(store.error.value).toBe(text)
  expect(log).toHaveBeenCalledWith(text, failure)
})

it('shows a reason that is written for the person', async () => {
  const store = failing(new PlainError('This booking changed. Open it again.'))

  await expect(store.updateBooking({} as never)).rejects.toThrow()

  expect(store.error.value).toBe('This booking changed. Open it again.')
})
