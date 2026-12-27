import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  PlainError,
  plainReason,
} from '@/domains/trip-data/services/plain-error'
import { FULL_MESSAGE } from '@/shared/db/storage-full'

const FALLBACK = 'Tabiki could not import the trip. Try again.'
const COPY =
  'Tabiki could not copy the file "ticket.pdf". Try the import again.'

let log: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  log = vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => log.mockRestore())

it('shows a message that is written for the person', () => {
  expect(plainReason(new PlainError(COPY), FALLBACK)).toBe(COPY)
})

it('keeps a technical reason in the log', () => {
  const error = new Error('SQLITE_CONSTRAINT')
  expect(plainReason(error, FALLBACK)).toBe(FALLBACK)
  expect(log).toHaveBeenCalledWith(`[import] ${FALLBACK}`, error)
})

it('says that the phone is full when that stops the copy of a file', () => {
  const cause = new DOMException('no space', 'QuotaExceededError')
  const error = new PlainError(COPY, { cause })
  expect(plainReason(error, FALLBACK)).toBe(FULL_MESSAGE)
})
