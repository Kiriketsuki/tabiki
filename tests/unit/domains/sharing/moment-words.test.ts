// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { momentWords } from '@/domains/sharing/composables/use-moment-words'

const ZONE = 'Asia/Singapore'
const PUBLISHED = '2026-12-27T14:10:00Z'

describe('the time of a publish', () => {
  it.each([
    ['on the same day', '2026-12-27T15:59:00Z', '22:10'],
    ['one minute after midnight', '2026-12-27T16:01:00Z', 'Sun 27 Dec, 22:10'],
    ['a year later', '2027-12-27T15:00:00Z', 'Sun 27 Dec, 22:10'],
  ])('is clear %s', (_when, now, words) => {
    expect(momentWords(PUBLISHED, new Date(now), ZONE)).toBe(words)
  })

  it('has 24 hours', () => {
    const early = new Date('2026-12-27T22:03:00Z')
    expect(momentWords(early.toISOString(), early, ZONE)).toBe('06:03')
  })
})
