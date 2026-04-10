// tests/unit/lib/trkip-format/parser/folder-parser.test.ts
import { describe, it, expect } from 'vitest'
import { parseFolder } from '@/lib/trkip-format/parser/folder-parser'

const TRIP_CONTENT = `---
type: trip
format_version: "1.0"
name: Test Trip
slug: test-trip
start_date: 2026-04-10
end_date: 2026-04-12
home_currency: USD
destinations:
  - name: Tokyo
    lat: 35.67
    lng: 139.65
map:
  pins: []
  tile_regions: []
  poi_cache: {}
---`

const DAY1_CONTENT = `---
type: day
format_version: "1.0"
trip: test-trip
date: 2026-04-10
day_number: 1
items:
  - id: arrive-a1b2
    type: transport
    name: Arrive
---`

const DAY2_CONTENT = `---
type: day
format_version: "1.0"
trip: test-trip
date: 2026-04-11
day_number: 2
items:
  - id: explore-c3d4
    type: activity
    name: Explore
---`

describe('parseFolder', () => {
  it('parses a folder with trip and day files', () => {
    const files = new Map([
      ['trip.trkip', TRIP_CONTENT],
      ['day-1.trkip', DAY1_CONTENT],
      ['day-2.trkip', DAY2_CONTENT],
    ])

    const result = parseFolder(files)
    expect(result.data).not.toBeNull()
    expect(result.data!.trip.name).toBe('Test Trip')
    expect(result.data!.days).toHaveLength(2)
    expect(result.data!.days[0].day_number).toBe(1)
    expect(result.data!.days[1].day_number).toBe(2)
  })

  it('sorts days by date', () => {
    const files = new Map([
      ['trip.trkip', TRIP_CONTENT],
      ['day-2.trkip', DAY2_CONTENT],
      ['day-1.trkip', DAY1_CONTENT],
    ])

    const result = parseFolder(files)
    expect(result.data!.days[0].date).toBe('2026-04-10')
    expect(result.data!.days[1].date).toBe('2026-04-11')
  })

  it('returns error when no trip file found', () => {
    const files = new Map([['day-1.trkip', DAY1_CONTENT]])
    const result = parseFolder(files)
    expect(result.data).toBeNull()
    expect(
      result.validation.errors.some((e) =>
        e.message.includes('No valid trip file'),
      ),
    ).toBe(true)
  })

  it('collects errors from individual files', () => {
    const badDay = `---
type: day
format_version: "1.0"
trip: test-trip
date: bad-date
day_number: 1
items: []
---`
    const files = new Map([
      ['trip.trkip', TRIP_CONTENT],
      ['day-1.trkip', badDay],
    ])

    const result = parseFolder(files)
    expect(result.data).toBeNull()
    expect(result.validation.errors.length).toBeGreaterThan(0)
  })

  it('ignores non-.trkip files', () => {
    const files = new Map([
      ['trip.trkip', TRIP_CONTENT],
      ['notes.md', '# Notes'],
      ['day-1.trkip', DAY1_CONTENT],
    ])

    const result = parseFolder(files)
    expect(result.data).not.toBeNull()
    expect(result.data!.days).toHaveLength(1)
  })

  it('returns no warning when trip slugs match', () => {
    const files = new Map([
      ['trip.trkip', TRIP_CONTENT],
      ['day-1.trkip', DAY1_CONTENT],
    ])

    const result = parseFolder(files)
    expect(result.validation.warnings.some((w) => w.field === 'trip')).toBe(
      false,
    )
  })

  it('preserves map blocks without warning', () => {
    const files = new Map([
      ['trip.trkip', TRIP_CONTENT],
      ['day-1.trkip', DAY1_CONTENT],
    ])

    const result = parseFolder(files)
    expect(result.data?.trip.map).toBeDefined()
    expect(result.validation.warnings.some((w) => w.field === 'map')).toBe(
      false,
    )
  })

  it('propagates frontmatter error for bad-YAML file instead of routing to day parser', () => {
    const badYamlTrip = `---
type: trip
name: Bad YAML
invalid: [unterminated
---`
    const files = new Map([
      ['trip.trkip', badYamlTrip],
      ['day-1.trkip', DAY1_CONTENT],
    ])

    const result = parseFolder(files)
    expect(result.data).toBeNull()
    const fmError = result.validation.errors.find(
      (e) => e.field === 'trip.trkip:frontmatter',
    )
    expect(fmError).toBeDefined()
    expect(fmError!.message).toContain('YAML')
    // Should NOT have day-level errors for the trip file
    expect(
      result.validation.errors.some((e) =>
        e.field?.startsWith('trip.trkip:type'),
      ),
    ).toBe(false)
  })

  it('warns and skips file with missing type field', () => {
    const noTypeFile = `---
format_version: "1.0"
some_field: value
---`
    const files = new Map([
      ['trip.trkip', TRIP_CONTENT],
      ['mystery.trkip', noTypeFile],
      ['day-1.trkip', DAY1_CONTENT],
    ])

    const result = parseFolder(files)
    expect(result.data).not.toBeNull()
    expect(result.data!.days).toHaveLength(1)
    expect(
      result.validation.warnings.some(
        (w) =>
          w.field === 'mystery.trkip:type' &&
          w.message.includes('Unrecognized or missing'),
      ),
    ).toBe(true)
  })

  it('warns and skips file with unrecognized type', () => {
    const checklistFile = `---
type: checklist
format_version: "1.0"
items: []
---`
    const files = new Map([
      ['trip.trkip', TRIP_CONTENT],
      ['checklist.trkip', checklistFile],
      ['day-1.trkip', DAY1_CONTENT],
    ])

    const result = parseFolder(files)
    expect(result.data).not.toBeNull()
    expect(result.data!.days).toHaveLength(1)
    expect(
      result.validation.warnings.some(
        (w) =>
          w.field === 'checklist.trkip:type' && w.message.includes('checklist'),
      ),
    ).toBe(true)
  })

  it('returns data: null when a day file has bad YAML', () => {
    const badYamlDay = `---
type: day
format_version: "1.0"
trip: test-trip
date: 2026-04-10
invalid: [unterminated
---`
    const files = new Map([
      ['trip.trkip', TRIP_CONTENT],
      ['day-1.trkip', badYamlDay],
    ])

    const result = parseFolder(files)
    expect(result.data).toBeNull()
    const fmError = result.validation.errors.find(
      (e) => e.field === 'day-1.trkip:frontmatter',
    )
    expect(fmError).toBeDefined()
    expect(fmError!.message).toContain('YAML')
  })

  it('returns data: null when a day file has missing closing delimiter', () => {
    const missingDelimiter = `---
type: day
format_version: "1.0"
trip: test-trip
date: 2026-04-10
day_number: 1
items: []`
    const files = new Map([
      ['trip.trkip', TRIP_CONTENT],
      ['day-1.trkip', missingDelimiter],
    ])

    const result = parseFolder(files)
    expect(result.data).toBeNull()
    const fmError = result.validation.errors.find(
      (e) => e.field === 'day-1.trkip:frontmatter',
    )
    expect(fmError).toBeDefined()
    expect(fmError!.message).toContain('closing')
  })

  it('warns when multiple trip files are present', () => {
    const secondTrip = `---
type: trip
format_version: "1.0"
name: Second Trip
slug: second-trip
start_date: 2026-05-01
end_date: 2026-05-03
home_currency: EUR
destinations:
  - name: Paris
    lat: 48.85
    lng: 2.35
---`
    const files = new Map([
      ['trip.trkip', TRIP_CONTENT],
      ['trip2.trkip', secondTrip],
      ['day-1.trkip', DAY1_CONTENT],
    ])

    const result = parseFolder(files)
    expect(result.data).not.toBeNull()
    expect(
      result.validation.warnings.some(
        (w) =>
          w.field === 'trip2.trkip:type' &&
          w.message.includes('Multiple trip files'),
      ),
    ).toBe(true)
  })

  it('returns no warning when day_numbers match positions', () => {
    const files = new Map([
      ['trip.trkip', TRIP_CONTENT],
      ['day-1.trkip', DAY1_CONTENT],
      ['day-2.trkip', DAY2_CONTENT],
    ])

    const result = parseFolder(files)
    expect(
      result.validation.warnings.some((w) => w.field === 'day_number'),
    ).toBe(false)
  })
})
