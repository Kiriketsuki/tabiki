import { describe, it, expect, vi } from 'vitest'
import { parseFolder } from '@/lib/trkip-format'
import { mapTripFolder } from '@/domains/trip-data/mappers/type-mapper'
import { SkillPackageService } from '@/domains/trip-data/services/skill-package-service'
import type { FullTrip } from '@/domains/trip/models/persisted'
import { readFileSync } from 'fs'
import { resolve } from 'path'

// ---------------------------------------------------------------------------
// Mock raw import for cheatsheet — reads the REAL file from disk
// ---------------------------------------------------------------------------

vi.mock('@/../docs/trkip-format-cheatsheet.md?raw', async () => {
  const fs = await import('fs')
  const path = await import('path')
  const content = fs.readFileSync(
    path.resolve(__dirname, '../../../../docs/trkip-format-cheatsheet.md'),
    'utf-8',
  )
  return { default: content }
})

// ---------------------------------------------------------------------------
// Fixture — rich .trkip folder
// ---------------------------------------------------------------------------

const TRIP_CONTENT = `---
type: trip
format_version: "1.0"
name: Japan 2026
slug: japan-2026
start_date: 2026-04-01
end_date: 2026-04-03
home_currency: JPY
destinations:
  - name: Osaka
    lat: 34.6937
    lng: 135.5023
  - name: Tokyo
    lat: 35.6762
    lng: 139.6503
---
`

const DAY1_CONTENT = `---
type: day
format_version: "1.0"
trip: japan-2026
date: 2026-04-01
day_number: 1
title: Arrival Day
items:
  - id: item-arrive
    type: transport
    name: Arrive at KIX
    cost:
      amount: 1250
      currency: JPY
  - id: item-dinner
    type: meal
    name: Ramen Dinner
    cost:
      amount: 850
      currency: JPY
---
`

const DAY2_CONTENT = `---
type: day
format_version: "1.0"
trip: japan-2026
date: 2026-04-02
day_number: 2
title: Exploration
items:
  - id: item-temple
    type: activity
    name: Fushimi Inari
---
`

const DAY3_CONTENT = `---
type: day
format_version: "1.0"
trip: japan-2026
date: 2026-04-03
day_number: 3
title: Tokyo Day
items:
  - id: item-shinjuku
    type: activity
    name: Shinjuku Walk
  - id: item-sushi
    type: meal
    name: Sushi Lunch
    cost:
      amount: 3200
      currency: JPY
---
`

function makeFixtureFiles(): Map<string, string> {
  return new Map([
    ['trip.trkip', TRIP_CONTENT],
    ['day-1.trkip', DAY1_CONTENT],
    ['day-2.trkip', DAY2_CONTENT],
    ['day-3.trkip', DAY3_CONTENT],
  ])
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function buildFullTrip(files: Map<string, string>): FullTrip {
  const parseResult = parseFolder(files)
  if (parseResult.data === null) {
    throw new Error(
      `Fixture parse failed: ${JSON.stringify(parseResult.validation.errors)}`,
    )
  }
  const now = '2026-03-26T00:00:00.000Z'
  const entities = mapTripFolder(parseResult.data, now)
  return {
    trip: entities.trip,
    destinations: entities.destinations,
    days: entities.days,
    items: entities.items,
    tags: entities.tags,
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('Skill package integration', () => {
  it('Package contains all required files', async () => {
    const fullTrip = buildFullTrip(makeFixtureFiles())
    const service = new SkillPackageService(() => Promise.resolve(fullTrip))

    const result = await service.buildPackage('japan-2026')

    expect(result.files.has('README.md')).toBe(true)
    expect(result.files.has('skill.md')).toBe(true)
    expect(result.files.has('context/schema.md')).toBe(true)
    expect(result.files.has('context/trip.trkip')).toBe(true)
    expect(result.files.has('context/existing/day-1.trkip')).toBe(true)
    expect(result.files.has('context/existing/day-2.trkip')).toBe(true)
    expect(result.files.has('context/existing/day-3.trkip')).toBe(true)
  })

  it('context/trip.trkip re-parses without errors', async () => {
    const fullTrip = buildFullTrip(makeFixtureFiles())
    const service = new SkillPackageService(() => Promise.resolve(fullTrip))

    const result = await service.buildPackage('japan-2026')

    // Reconstruct a parseable folder from the context files
    const reparseFiles = new Map<string, string>()
    reparseFiles.set('trip.trkip', result.files.get('context/trip.trkip')!)
    for (const [key, content] of result.files) {
      if (key.startsWith('context/existing/')) {
        const filename = key.replace('context/existing/', '')
        reparseFiles.set(filename, content)
      }
    }

    const reparseResult = parseFolder(reparseFiles)
    expect(reparseResult.data).not.toBeNull()
    expect(reparseResult.validation.errors).toHaveLength(0)
  })

  it('Each context/existing/day-*.trkip re-parses without errors', async () => {
    const fullTrip = buildFullTrip(makeFixtureFiles())
    const service = new SkillPackageService(() => Promise.resolve(fullTrip))

    const result = await service.buildPackage('japan-2026')

    const reparseFiles = new Map<string, string>()
    reparseFiles.set('trip.trkip', result.files.get('context/trip.trkip')!)
    for (const [key, content] of result.files) {
      if (key.startsWith('context/existing/')) {
        const filename = key.replace('context/existing/', '')
        reparseFiles.set(filename, content)
      }
    }

    const reparseResult = parseFolder(reparseFiles)
    expect(reparseResult.data).not.toBeNull()
    expect(reparseResult.data!.days).toHaveLength(3)
    expect(reparseResult.validation.errors).toHaveLength(0)
  })

  it('context/schema.md is byte-identical to the cheatsheet', async () => {
    const fullTrip = buildFullTrip(makeFixtureFiles())
    const service = new SkillPackageService(() => Promise.resolve(fullTrip))

    const result = await service.buildPackage('japan-2026')

    const realCheatsheet = readFileSync(
      resolve(__dirname, '../../../../docs/trkip-format-cheatsheet.md'),
      'utf-8',
    )
    expect(result.files.get('context/schema.md')).toBe(realCheatsheet)
  })

  it('skill.md contains required sections', async () => {
    const fullTrip = buildFullTrip(makeFixtureFiles())
    const service = new SkillPackageService(() => Promise.resolve(fullTrip))

    const result = await service.buildPackage('japan-2026')
    const skillMd = result.files.get('skill.md')!

    expect(skillMd).toContain('Role')
    expect(skillMd).toContain('Format Rules')
    expect(skillMd).toContain('Example')
    expect(skillMd).toContain('Your Trip')
    expect(skillMd).toContain('Existing Days')
    expect(skillMd).toContain('Japan 2026')
    expect(skillMd).toContain('japan-2026')
  })

  it('Trip with zero days produces valid package', async () => {
    const fullTrip = buildFullTrip(makeFixtureFiles())
    const emptyTrip: FullTrip = {
      ...fullTrip,
      days: [],
      items: [],
      bookings: [],
      booking_links: [],
      booking_attachments: [],
    }
    const service = new SkillPackageService(() => Promise.resolve(emptyTrip))

    const result = await service.buildPackage('japan-2026')

    // No files under context/existing/
    for (const key of result.files.keys()) {
      expect(key.startsWith('context/existing/')).toBe(false)
    }

    expect(result.files.get('skill.md')).toContain('No days planned yet')
  })

  it('User prompt appears in skill.md when provided', async () => {
    const fullTrip = buildFullTrip(makeFixtureFiles())
    const service = new SkillPackageService(() => Promise.resolve(fullTrip))

    const result = await service.buildPackage(
      'japan-2026',
      'Plan days 4-5, focus on food',
    )
    const skillMd = result.files.get('skill.md')!

    expect(skillMd).toContain('User Request')
    expect(skillMd).toContain('Plan days 4-5, focus on food')
  })

  it('User prompt section absent when not provided', async () => {
    const fullTrip = buildFullTrip(makeFixtureFiles())
    const service = new SkillPackageService(() => Promise.resolve(fullTrip))

    const result = await service.buildPackage('japan-2026')
    const skillMd = result.files.get('skill.md')!

    expect(skillMd).not.toContain('User Request')
  })

  it('Result metadata is correct', async () => {
    const fullTrip = buildFullTrip(makeFixtureFiles())
    const service = new SkillPackageService(() => Promise.resolve(fullTrip))

    const result = await service.buildPackage('japan-2026')

    expect(result.tripSlug).toBe('japan-2026')
    expect(result.tripName).toBe('Japan 2026')
    expect(result.dayCount).toBe(3)
    expect(result.itemCount).toBe(5)
  })
})
