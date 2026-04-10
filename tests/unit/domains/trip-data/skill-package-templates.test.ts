import { describe, it, expect } from 'vitest'
import { generateSkillMd } from '@/domains/trip-data/templates/skill-template'
import { generateReadmeMd } from '@/domains/trip-data/templates/readme-template'
import { flattenForClipboard } from '@/domains/trip-data/templates/clipboard-template'
import type { FullTrip } from '@/domains/trip/models/persisted'
// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const FULL_TRIP: FullTrip = {
  trip: {
    id: 'japan-2026',
    slug: 'japan-2026',
    format_version: '1.0',
    name: 'Japan 2026',
    start_date: '2026-04-01',
    end_date: '2026-04-10',
    home_currency: 'JPY',
    status: 'planning',
    body: '',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  },
  destinations: [
    {
      id: 'dest-001',
      trip_id: 'japan-2026',
      name: 'Tokyo',
      lat: 35.6762,
      lng: 139.6503,
      sort_order: 0,
    },
    {
      id: 'dest-002',
      trip_id: 'japan-2026',
      name: 'Kyoto',
      lat: 35.0116,
      lng: 135.7681,
      sort_order: 1,
    },
  ],
  days: [
    {
      id: 'day-001',
      trip_id: 'japan-2026',
      format_version: '1.0',
      date: '2026-04-01',
      day_number: 1,
      title: 'Arrival',
      body: '',
    },
    {
      id: 'day-002',
      trip_id: 'japan-2026',
      format_version: '1.0',
      date: '2026-04-02',
      day_number: 2,
      title: 'City Tour',
      body: '',
    },
  ],
  items: [
    {
      id: 'item-001',
      day_id: 'day-001',
      type: 'activity',
      name: 'Check-in Hotel',
      sort_order: 0,
    },
    {
      id: 'item-002',
      day_id: 'day-001',
      type: 'meal',
      name: 'Ramen Dinner',
      sort_order: 1,
    },
    {
      id: 'item-003',
      day_id: 'day-002',
      type: 'activity',
      name: 'Senso-ji Temple',
      sort_order: 0,
    },
  ],
  bookings: [],
  booking_links: [],
  booking_attachments: [],
  tags: ['japan', 'food'],
}

const EMPTY_TRIP: FullTrip = {
  trip: { ...FULL_TRIP.trip, name: 'Empty Trip', slug: 'empty-trip' },
  destinations: [],
  days: [],
  items: [],
  bookings: [],
  booking_links: [],
  booking_attachments: [],
  tags: [],
}

// ---------------------------------------------------------------------------
// generateSkillMd
// ---------------------------------------------------------------------------

describe('generateSkillMd()', () => {
  it('contains role instruction section', () => {
    const result = generateSkillMd(FULL_TRIP)
    expect(result).toContain('## Role')
    expect(result).toContain('You are a trip planning assistant')
  })

  it('contains format rules section', () => {
    const result = generateSkillMd(FULL_TRIP)
    expect(result).toContain('## Format Rules')
    expect(result).toContain('type: day')
    expect(result).toContain('minor units')
  })

  it('contains minimal example with trip and day', () => {
    const result = generateSkillMd(FULL_TRIP)
    expect(result).toContain('## Example')
    expect(result).toContain('### trip.trkip')
    expect(result).toContain('### day-1.trkip')
    expect(result).toContain('```yaml')
  })

  it('contains trip metadata — name, slug, dates, currency', () => {
    const result = generateSkillMd(FULL_TRIP)
    expect(result).toContain('**Name**: Japan 2026')
    expect(result).toContain('**Slug**: japan-2026')
    expect(result).toContain('**Dates**: 2026-04-01 to 2026-04-10')
    expect(result).toContain('**Currency**: JPY')
  })

  it('contains destinations list', () => {
    const result = generateSkillMd(FULL_TRIP)
    expect(result).toContain('Tokyo')
    expect(result).toContain('Kyoto')
  })

  it('contains existing days summary with correct counts', () => {
    const result = generateSkillMd(FULL_TRIP)
    expect(result).toContain('## Existing Days')
    expect(result).toContain('Day 1')
    expect(result).toContain('Day 2')
    // Day 1 has 2 items
    expect(result).toContain('2 items')
    // Day 2 has 1 item (singular)
    expect(result).toContain('1 item')
    expect(result).not.toContain('1 items')
  })

  it('day summary lists item names', () => {
    const result = generateSkillMd(FULL_TRIP)
    expect(result).toContain('Check-in Hotel')
    expect(result).toContain('Ramen Dinner')
    expect(result).toContain('Senso-ji Temple')
  })

  it('includes user prompt section when provided', () => {
    const result = generateSkillMd(FULL_TRIP, 'Plan days 6-8, focus on food')
    expect(result).toContain('## User Request')
    expect(result).toContain('Plan days 6-8, focus on food')
  })

  it('omits user prompt section when not provided', () => {
    const result = generateSkillMd(FULL_TRIP)
    expect(result).not.toContain('## User Request')
  })

  it('omits user prompt section when empty string', () => {
    const result = generateSkillMd(FULL_TRIP, '')
    expect(result).not.toContain('## User Request')
  })

  it('shows "No days planned yet" for trip with zero days', () => {
    const result = generateSkillMd(EMPTY_TRIP)
    expect(result).toContain('No days planned yet')
  })

  it('handles trip with no destinations — shows "None specified"', () => {
    const result = generateSkillMd(EMPTY_TRIP)
    expect(result).toContain('None specified')
  })
})

// ---------------------------------------------------------------------------
// generateReadmeMd
// ---------------------------------------------------------------------------

describe('generateReadmeMd()', () => {
  it('contains trip name in heading', () => {
    const result = generateReadmeMd('Japan 2026')
    expect(result).toContain('# Japan 2026 — AI Skill Package')
  })

  it('contains quick start instructions', () => {
    const result = generateReadmeMd('Japan 2026')
    expect(result).toContain('## Quick Start')
    expect(result).toContain('chat-based AI')
    expect(result).toContain('file-based AI')
  })

  it('contains file listing table', () => {
    const result = generateReadmeMd('Japan 2026')
    expect(result).toContain('## Contents')
    expect(result).toContain('skill.md')
    expect(result).toContain('context/schema.md')
    expect(result).toContain('context/trip.trkip')
    expect(result).toContain('context/existing/')
  })
})

// ---------------------------------------------------------------------------
// flattenForClipboard
// ---------------------------------------------------------------------------

describe('flattenForClipboard()', () => {
  it('produces correct file delimiters', () => {
    const files = new Map([
      ['README.md', 'readme content'],
      ['skill.md', 'skill content'],
    ])
    const result = flattenForClipboard(files)
    expect(result).toContain('======== FILE: README.md ========')
    expect(result).toContain('======== FILE: skill.md ========')
  })

  it('README.md appears first', () => {
    const files = new Map([
      ['skill.md', 'skill content'],
      ['README.md', 'readme content'],
      ['context/schema.md', 'schema content'],
    ])
    const result = flattenForClipboard(files)
    const readmePos = result.indexOf('FILE: README.md')
    const skillPos = result.indexOf('FILE: skill.md')
    expect(readmePos).toBeLessThan(skillPos)
  })

  it('skill.md appears second (after README.md)', () => {
    const files = new Map([
      ['context/schema.md', 'schema content'],
      ['skill.md', 'skill content'],
      ['README.md', 'readme content'],
    ])
    const result = flattenForClipboard(files)
    const skillPos = result.indexOf('FILE: skill.md')
    const schemaPos = result.indexOf('FILE: context/schema.md')
    expect(skillPos).toBeLessThan(schemaPos)
  })

  it('context files appear sorted alphabetically', () => {
    const files = new Map([
      ['README.md', 'readme'],
      ['skill.md', 'skill'],
      ['context/existing/day-2.trkip', 'day2'],
      ['context/existing/day-1.trkip', 'day1'],
      ['context/schema.md', 'schema'],
    ])
    const result = flattenForClipboard(files)
    const day1Pos = result.indexOf('FILE: context/existing/day-1.trkip')
    const day2Pos = result.indexOf('FILE: context/existing/day-2.trkip')
    const schemaPos = result.indexOf('FILE: context/schema.md')
    // 'context/existing/...' < 'context/schema.md' alphabetically ('e' < 's')
    expect(day1Pos).toBeLessThan(schemaPos)
    expect(day1Pos).toBeLessThan(day2Pos)
  })

  it('file content appears after delimiter', () => {
    const files = new Map([['README.md', 'hello world']])
    const result = flattenForClipboard(files)
    expect(result).toContain('======== FILE: README.md ========\n\nhello world')
  })

  it('empty map produces empty string', () => {
    const result = flattenForClipboard(new Map())
    expect(result).toBe('')
  })

  it('no trailing blank lines at end of output', () => {
    const files = new Map([
      ['README.md', 'readme\n\n'],
      ['skill.md', 'skill\n'],
    ])
    const result = flattenForClipboard(files)
    expect(result).not.toMatch(/\s+$/)
  })
})
