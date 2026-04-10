import { describe, it, expect, vi } from 'vitest'
import type { FullTrip } from '@/domains/trip/models/persisted'

// ---------------------------------------------------------------------------
// Mock cheatsheet raw import
// ---------------------------------------------------------------------------

vi.mock('@/../docs/trkip-format-cheatsheet.md?raw', () => ({
  default: '# Mock Cheatsheet\nThis is a mock.',
}))

// Import after mock registration
import { SkillPackageService } from '@/domains/trip-data/services/skill-package-service'

// ---------------------------------------------------------------------------
// FullTrip fixture
// ---------------------------------------------------------------------------

const FULL_TRIP: FullTrip = {
  trip: {
    id: 'japan-2026',
    slug: 'japan-2026',
    format_version: '1.0',
    name: 'Japan 2026',
    start_date: '2026-04-01',
    end_date: '2026-04-03',
    home_currency: 'JPY',
    status: 'planning',
    body: '',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  },
  destinations: [
    {
      id: 'dest-1',
      trip_id: 'japan-2026',
      name: 'Tokyo',
      lat: 35.6762,
      lng: 139.6503,
      sort_order: 0,
    },
  ],
  days: [
    {
      id: 'day-001',
      trip_id: 'japan-2026',
      format_version: '1.0',
      date: '2026-04-01',
      day_number: 1,
      title: 'Arrival Day',
      body: '',
    },
    {
      id: 'day-002',
      trip_id: 'japan-2026',
      format_version: '1.0',
      date: '2026-04-02',
      day_number: 2,
      title: 'Exploration',
      body: '',
    },
  ],
  items: [
    {
      id: 'arrive-kix-a1b2',
      day_id: 'day-001',
      type: 'transport',
      name: 'Arrive at KIX',
      sort_order: 0,
    },
    {
      id: 'ramen-dinner-c3d4',
      day_id: 'day-001',
      type: 'meal',
      name: 'Ramen Dinner',
      sort_order: 1,
    },
    {
      id: 'fushimi-inari-e5f6',
      day_id: 'day-002',
      type: 'activity',
      name: 'Fushimi Inari',
      sort_order: 0,
    },
  ],
  bookings: [],
  booking_links: [],
  booking_attachments: [],
  tags: [],
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('SkillPackageService — buildPackage', () => {
  it('returns all expected top-level file keys', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const service = new SkillPackageService(findWithEverything)

    const result = await service.buildPackage('japan-2026')

    expect(result.files.has('README.md')).toBe(true)
    expect(result.files.has('skill.md')).toBe(true)
    expect(result.files.has('context/schema.md')).toBe(true)
    expect(result.files.has('context/trip.trkip')).toBe(true)
  })

  it('places day files under context/existing/', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const service = new SkillPackageService(findWithEverything)

    const result = await service.buildPackage('japan-2026')

    const dayFiles = [...result.files.keys()].filter((k) =>
      k.startsWith('context/existing/'),
    )
    expect(dayFiles.length).toBeGreaterThan(0)
    for (const key of dayFiles) {
      expect(key).toMatch(/^context\/existing\/day-\d+\.trkip$/)
    }
  })

  it('does not put trip.trkip under context/existing/', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const service = new SkillPackageService(findWithEverything)

    const result = await service.buildPackage('japan-2026')

    expect(result.files.has('context/existing/trip.trkip')).toBe(false)
  })

  it('schema.md contains mock cheatsheet content', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const service = new SkillPackageService(findWithEverything)

    const result = await service.buildPackage('japan-2026')

    expect(result.files.get('context/schema.md')).toBe(
      '# Mock Cheatsheet\nThis is a mock.',
    )
  })

  it('result metadata is correct', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const service = new SkillPackageService(findWithEverything)

    const result = await service.buildPackage('japan-2026')

    expect(result.tripSlug).toBe('japan-2026')
    expect(result.tripName).toBe('Japan 2026')
    expect(result.dayCount).toBe(2)
    expect(result.itemCount).toBe(3)
    expect(result.exportedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  })

  it('throws when trip is not found', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(null)
    const service = new SkillPackageService(findWithEverything)

    await expect(service.buildPackage('missing-trip')).rejects.toThrow(
      'missing-trip',
    )
  })

  it('skill.md contains trip name', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const service = new SkillPackageService(findWithEverything)

    const result = await service.buildPackage('japan-2026')

    expect(result.files.get('skill.md')).toContain('Japan 2026')
  })

  it('skill.md contains format rules', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const service = new SkillPackageService(findWithEverything)

    const result = await service.buildPackage('japan-2026')

    const skillContent = result.files.get('skill.md')!
    expect(skillContent).toContain('format_version')
    expect(skillContent).toContain('minor units')
  })

  it('skill.md includes user prompt when provided', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const service = new SkillPackageService(findWithEverything)

    const result = await service.buildPackage(
      'japan-2026',
      'Plan days 4-5, focus on food',
    )

    const skillContent = result.files.get('skill.md')!
    expect(skillContent).toContain('User Request')
    expect(skillContent).toContain('Plan days 4-5, focus on food')
  })

  it('skill.md omits user request section when no prompt given', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const service = new SkillPackageService(findWithEverything)

    const result = await service.buildPackage('japan-2026')

    expect(result.files.get('skill.md')).not.toContain('User Request')
  })
})
