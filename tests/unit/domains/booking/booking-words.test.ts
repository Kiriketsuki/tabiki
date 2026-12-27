import { expect, it } from 'vitest'
import {
  countText,
  fileSizeText,
} from '@/domains/booking/services/booking-words'

it.each([
  [0, '1 KB'],
  [3, '1 KB'],
  [24_600, '24 KB'],
  [1024 * 1024 - 1, '1 MB'],
  [1_500_000, '1.4 MB'],
  [25 * 1024 * 1024, '25 MB'],
])('writes %i bytes as %s', (bytes, text) => {
  expect(fileSizeText(bytes)).toBe(text)
})

it('uses the word for one thing or for many', () => {
  expect([0, 1, 2].map((n) => countText(n, 'person', 'people'))).toEqual([
    '0 people',
    '1 person',
    '2 people',
  ])
})
