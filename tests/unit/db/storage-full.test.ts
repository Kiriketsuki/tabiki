import { expect, it } from 'vitest'
import { isStorageFull } from '@/shared/db/storage-full'

it.each([
  new DOMException('No room', 'QuotaExceededError'),
  { name: 'QuotaExceededError' },
  new Error('database or disk is full'),
  new Error('SQLite error 13: database or disk is full'),
  new Error('SQLITE_FULL'),
  new Error('Save failed', {
    cause: new DOMException('', 'QuotaExceededError'),
  }),
])('recognises a full phone from %s', (error) => {
  expect(isStorageFull(error)).toBe(true)
})

it.each([
  null,
  13,
  new Error('database is locked'),
  new Error('Full name required'),
  new DOMException('Access denied', 'SecurityError'),
])('keeps other failures distinct for %s', (error) => {
  expect(isStorageFull(error)).toBe(false)
})
