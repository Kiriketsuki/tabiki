import { describe, it, expect } from 'vitest'
import { parseFolder } from '@/lib/trkip-format'
import { mapTripFolder } from '@/domains/trip-data/mappers/type-mapper'
import { ExportService } from '@/domains/trip-data/services/export-service'
import type { FullTrip } from '@/domains/trip/models/persisted'

// ---------------------------------------------------------------------------
// Fixture — rich .trkip folder with extra_fields, tags, costs, sort_order
// ---------------------------------------------------------------------------

const TRIP_CONTENT = `---
type: trip
format_version: "1.0"
name: Japan 2026
slug: japan-2026
start_date: 2026-04-01
end_date: 2026-04-03
home_currency: JPY
weather_api: openmeteo
tags: [japan, food]
map:
  pins:
    - id: pin-1
      trip_id: japan-2026
      source: poi
      day_id: null
      sort_order: null
      location:
        lat: 35.6762
        lng: 139.6503
        name: Tokyo Pin
      poi_data: null
      created_at: "2026-03-26T00:00:00.000Z"
      updated_at: "2026-03-26T00:00:00.000Z"
  tile_regions:
    - id: map-region:japan-2026
      trip_id: japan-2026
      name: Japan 2026
      bbox: [135, 34, 140, 36]
      zoom_min: 5
      zoom_max: 12
      pmtiles_url: "https://example.com/japan.pmtiles"
      bytes_estimate: 123456
      status: available
      downloaded_at: "2026-03-26T00:00:00.000Z"
      expires_at: "2026-04-06T00:00:00.000Z"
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
    pins: entities.pins,
    tags: entities.tags,
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('Export integration — full round-trip', () => {
  it('export produces a file for each day plus trip.trkip', async () => {
    const fullTrip = buildFullTrip(makeFixtureFiles())
    const service = new ExportService(() => Promise.resolve(fullTrip))

    const result = await service.exportTrip('japan-2026')

    expect(result.files.has('trip.trkip')).toBe(true)
    expect(result.files.has('day-1.trkip')).toBe(true)
    expect(result.files.has('day-2.trkip')).toBe(true)
    expect(result.files.has('day-3.trkip')).toBe(true)
    expect(result.dayCount).toBe(3)
  })

  it('exported files re-parse without errors', async () => {
    const fullTrip = buildFullTrip(makeFixtureFiles())
    const service = new ExportService(() => Promise.resolve(fullTrip))

    const result = await service.exportTrip('japan-2026')

    const reParseResult = parseFolder(result.files as Map<string, string>)
    expect(reParseResult.data).not.toBeNull()
    expect(reParseResult.validation.errors).toHaveLength(0)
  })

  it('trip metadata round-trips correctly', async () => {
    const fullTrip = buildFullTrip(makeFixtureFiles())
    const service = new ExportService(() => Promise.resolve(fullTrip))

    const result = await service.exportTrip('japan-2026')

    const reParseResult = parseFolder(result.files as Map<string, string>)
    const reTrip = reParseResult.data!.trip

    expect(reTrip.name).toBe('Japan 2026')
    expect(reTrip.slug).toBe('japan-2026')
    expect(reTrip.start_date).toBe('2026-04-01')
    expect(reTrip.end_date).toBe('2026-04-03')
    expect(reTrip.home_currency).toBe('JPY')
  })

  it('tags round-trip correctly', async () => {
    const fullTrip = buildFullTrip(makeFixtureFiles())
    const service = new ExportService(() => Promise.resolve(fullTrip))

    const result = await service.exportTrip('japan-2026')

    const reParseResult = parseFolder(result.files as Map<string, string>)
    const reTrip = reParseResult.data!.trip
    const tags = (reTrip as Record<string, unknown>)['tags'] as string[]

    expect(tags).toContain('japan')
    expect(tags).toContain('food')
  })

  it('extra fields round-trip correctly (weather_api: openmeteo)', async () => {
    const fullTrip = buildFullTrip(makeFixtureFiles())
    const service = new ExportService(() => Promise.resolve(fullTrip))

    const result = await service.exportTrip('japan-2026')

    const reParseResult = parseFolder(result.files as Map<string, string>)
    const reTrip = reParseResult.data!.trip
    const weatherApi = (reTrip as Record<string, unknown>)['weather_api']

    expect(weatherApi).toBe('openmeteo')
  })

  it('map block round-trips correctly', async () => {
    const fullTrip = buildFullTrip(makeFixtureFiles())
    const service = new ExportService(() => Promise.resolve(fullTrip))

    const result = await service.exportTrip('japan-2026')

    const reParseResult = parseFolder(result.files as Map<string, string>)
    const map = reParseResult.data!.trip.map

    expect(map?.pins).toHaveLength(1)
    expect(map?.tile_regions).toHaveLength(1)
    expect(map?.pins[0].location.name).toBe('Tokyo Pin')
  })

  it('cost amounts are preserved as-is (no unit conversion — forward mapper stores as-is)', async () => {
    const fullTrip = buildFullTrip(makeFixtureFiles())
    const service = new ExportService(() => Promise.resolve(fullTrip))

    const result = await service.exportTrip('japan-2026')

    const reParseResult = parseFolder(result.files as Map<string, string>)
    const day1 = reParseResult.data!.days.find((d) => d.day_number === 1)!
    const arrivalItem = day1.items.find((i) => i.id === 'item-arrive')!

    expect(arrivalItem.cost?.amount).toBe(1250)
    expect(arrivalItem.cost?.currency).toBe('JPY')
  })

  it('sort order of destinations is preserved', async () => {
    const fullTrip = buildFullTrip(makeFixtureFiles())
    const service = new ExportService(() => Promise.resolve(fullTrip))

    const result = await service.exportTrip('japan-2026')

    const reParseResult = parseFolder(result.files as Map<string, string>)
    const destinations = reParseResult.data!.trip.destinations

    // Osaka comes first in fixture, Tokyo second
    expect(destinations[0].name).toBe('Osaka')
    expect(destinations[1].name).toBe('Tokyo')
  })

  it('day order is preserved (day_number ascending)', async () => {
    const fullTrip = buildFullTrip(makeFixtureFiles())
    const service = new ExportService(() => Promise.resolve(fullTrip))

    const result = await service.exportTrip('japan-2026')

    const reParseResult = parseFolder(result.files as Map<string, string>)
    const dayNumbers = reParseResult.data!.days.map((d) => d.day_number)

    expect(dayNumbers).toEqual([1, 2, 3])
  })

  it('day filter exports only requested days plus trip file', async () => {
    const fullTrip = buildFullTrip(makeFixtureFiles())
    const service = new ExportService(() => Promise.resolve(fullTrip))

    const result = await service.exportTrip('japan-2026', { days: [1, 3] })

    expect(result.files.has('trip.trkip')).toBe(true)
    expect(result.files.has('day-1.trkip')).toBe(true)
    expect(result.files.has('day-3.trkip')).toBe(true)
    expect(result.files.has('day-2.trkip')).toBe(false)
    expect(result.dayCount).toBe(2)
  })

  it('throws when trip is not found', async () => {
    const service = new ExportService(() => Promise.resolve(null))

    await expect(service.exportTrip('nonexistent-trip')).rejects.toThrow(
      'nonexistent-trip',
    )
  })

  it('full field-by-field round-trip: re-imported days and items match original', async () => {
    const fixtureFiles = makeFixtureFiles()
    const originalParseResult = parseFolder(fixtureFiles)
    const originalFolder = originalParseResult.data!

    const fullTrip = buildFullTrip(fixtureFiles)
    const service = new ExportService(() => Promise.resolve(fullTrip))

    const result = await service.exportTrip('japan-2026')
    const reParseResult = parseFolder(result.files as Map<string, string>)
    const reFolder = reParseResult.data!

    // Compare each day
    for (const originalDay of originalFolder.days) {
      const reDay = reFolder.days.find(
        (d) => d.day_number === originalDay.day_number,
      )!
      expect(reDay).toBeDefined()
      expect(reDay.date).toBe(originalDay.date)
      expect(reDay.title).toBe(originalDay.title)

      // Compare each item by id
      for (const originalItem of originalDay.items) {
        const reItem = reDay.items.find((i) => i.id === originalItem.id)!
        expect(reItem).toBeDefined()
        expect(reItem.type).toBe(originalItem.type)
        expect(reItem.name).toBe(originalItem.name)

        if (originalItem.cost !== undefined) {
          // Both forward and reverse mappers pass cost.amount as-is (no conversion).
          expect(reItem.cost?.amount).toBe(originalItem.cost.amount)
          expect(reItem.cost?.currency).toBe(originalItem.cost.currency)
        }
      }
    }
  })
})
