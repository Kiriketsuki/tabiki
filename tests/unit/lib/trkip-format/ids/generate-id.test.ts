// tests/unit/lib/trkip-format/ids/generate-id.test.ts
import { describe, it, expect, vi } from 'vitest'
import {
  generateBookingId,
  generateBookingAttachmentId,
} from '@/domains/booking/models/ids'
import { generateBudgetPlanId } from '@/domains/budget/models/ids'
import {
  slugify,
  generateItemId,
  generateTripSlug,
} from '@/lib/trkip-format/ids/generate-id'

describe('slugify', () => {
  it('lowercases and replaces spaces with hyphens', () => {
    expect(slugify('Meiji Shrine')).toBe('meiji-shrine')
  })

  it('strips non-alphanumeric-hyphen characters', () => {
    expect(slugify("Tokyo & Kyoto — Spring '26")).toBe('tokyo-kyoto-spring-26')
  })

  it('collapses consecutive hyphens', () => {
    expect(slugify('foo---bar')).toBe('foo-bar')
  })

  it('trims leading and trailing hyphens', () => {
    expect(slugify('--hello--')).toBe('hello')
  })

  it('truncates at word boundary when maxLength is set', () => {
    const long = 'this is a very long name that exceeds the limit'
    const result = slugify(long, 20)
    expect(result.length).toBeLessThanOrEqual(20)
    expect(result).not.toMatch(/-$/)
  })

  it('handles empty string', () => {
    expect(slugify('')).toBe('')
  })
})

describe('generateTripSlug', () => {
  it('produces a slug from trip name', () => {
    expect(generateTripSlug('Tokyo & Kyoto Spring 2026')).toBe(
      'tokyo-kyoto-spring-2026',
    )
  })

  it('caps at 50 characters', () => {
    const long = 'A'.repeat(60) + ' Trip'
    const slug = generateTripSlug(long)
    expect(slug.length).toBeLessThanOrEqual(50)
  })
})

describe('generateItemId', () => {
  it('produces slug-nanoid format', () => {
    const id = generateItemId('Meiji Shrine')
    expect(id).toMatch(/^meiji-shrine-[a-z0-9]{12}$/)
  })

  it('caps slug portion at 36 chars', () => {
    const long = 'A very long item name that is quite wordy and exceeds limits'
    const id = generateItemId(long)
    expect(id.slice(0, id.lastIndexOf('-')).length).toBeLessThanOrEqual(36)
  })

  it('keeps 36 slug characters and 12 random characters', () => {
    const long = 'A'.repeat(100)
    const id = generateItemId(long)
    expect(id).toMatch(/^a{36}-[a-z0-9]{12}$/)
  })

  it('rejects random bytes outside the alphabet instead of wrapping them', () => {
    const random = vi
      .spyOn(crypto, 'getRandomValues')
      .mockImplementation((bytes) => {
        if (!(bytes instanceof Uint8Array)) throw new Error('Expected bytes')
        return bytes.fill(random.mock.calls.length === 1 ? 255 : 35)
      })
    try {
      expect(generateItemId('Walk')).toBe('walk-999999999999')
      expect(random).toHaveBeenCalledTimes(2)
    } finally {
      random.mockRestore()
    }
  })

  it('uses fallback slug for all-special-character input', () => {
    const id = generateItemId('!!!')
    expect(id).toMatch(/^item-[a-z0-9]{12}$/)
    expect(id).not.toMatch(/^-/)
  })

  it('uses fallback slug for empty string', () => {
    const id = generateItemId('')
    expect(id).toMatch(/^item-[a-z0-9]{12}$/)
  })
})

it('uses 12 random characters on bookings, attachments and budget plans', () => {
  expect(generateBookingId('Flight')).toMatch(/^flight-[a-z0-9]{12}$/)
  expect(generateBookingAttachmentId('ticket.pdf')).toMatch(
    /^ticket-[a-z0-9]{12}$/,
  )
  expect(generateBudgetPlanId('portugal')).toMatch(
    /^budget-portugal-[a-z0-9]{12}$/,
  )
})

describe('generateTripSlug fallback', () => {
  it('returns "trip" for all-special-character input', () => {
    expect(generateTripSlug('!!!')).toBe('trip')
  })

  it('returns "trip" for empty string', () => {
    expect(generateTripSlug('')).toBe('trip')
  })
})
