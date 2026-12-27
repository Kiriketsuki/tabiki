import { describe, it, expect, vi } from 'vitest'

let nanoidCounter = 0
vi.mock('@/lib/trkip-format/ids/generate-id', async () => {
  const actual = await vi.importActual<
    typeof import('@/lib/trkip-format/ids/generate-id')
  >('@/lib/trkip-format/ids/generate-id')
  return {
    ...actual,
    generateNanoid: () => `nano${String(++nanoidCounter).padStart(3, '0')}`,
  }
})

// Import after mock registration so the mock is active
import { ImportService } from '@/domains/trip-data/services/import-service'
import { makeMockAdapter } from '@test/helpers/makeMockAdapter'
import type { FullTrip } from '@/domains/trip/models/persisted'
import type { TripFolder } from '@/lib/trkip-format'

// ---------------------------------------------------------------------------
// Raw .trkip content helpers
// ---------------------------------------------------------------------------

const VALID_TRIP_FILE = `---
type: trip
format_version: "1.0"
name: Japan 2026
slug: japan-2026
start_date: 2026-04-01
end_date: 2026-04-05
home_currency: JPY
destinations:
  - name: Tokyo
    lat: 35.6762
    lng: 139.6503
---
`

const MAP_TRIP_FILE = `---
type: trip
format_version: "1.0"
name: Japan 2026
slug: japan-2026
start_date: 2026-04-01
end_date: 2026-04-05
home_currency: JPY
map:
  pins:
    - id: pin-1
      trip_id: japan-2026
      source: poi
      day_id: null
      sort_order: null
      location:
        lat: 35.7148
        lng: 139.7967
        name: Senso-ji
      poi_data: null
      created_at: "2026-04-01T00:00:00.000Z"
      updated_at: "2026-04-01T00:00:00.000Z"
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
      downloaded_at: "2026-04-01T00:00:00.000Z"
      expires_at: "2026-04-06T00:00:00.000Z"
  poi_cache: {}
destinations:
  - name: Tokyo
    lat: 35.6762
    lng: 139.6503
---
`

const VALID_DAY_FILE = `---
type: day
format_version: "1.0"
trip: japan-2026
date: 2026-04-01
day_number: 1
items:
  - id: visit-temple
    type: activity
    name: Visit Temple
---
`

const BOOKING_TRIP_FILE = `---
type: trip
format_version: "1.0"
name: Japan 2026
slug: japan-2026
start_date: 2026-04-01
end_date: 2026-04-05
home_currency: JPY
destinations:
  - name: Tokyo
    lat: 35.6762
    lng: 139.6503
bookings:
  - id: ana-nh203
    type: flight
    status: confirmed
    name: ANA NH203
    confirmation_code: ABC123
    provider: ANA
    date_start: 2026-04-01
    date_end: 2026-04-01
    details:
      airline: ANA
      flight_number: NH203
      departure_time: "10:30"
      arrival_time: "14:00"
      cabin_class: economy
    item_ids:
      - visit-temple
    attachments:
      - id: ana-confirmation
        kind: document
        filename: ana-confirmation.pdf
        mime_type: application/pdf
        file_path: bookings/japan-2026/ana-nh203/ana-confirmation.pdf
        size_bytes: 1024
        created_at: "2026-04-01T00:00:00.000Z"
---
`

const MALFORMED_TRIP_FILE = `---
type: trip
format_version: "1.0"
name: Japan 2026
slug: japan-2026
start_date: 2026-04-01
end_date: 2026-04-05
home_currency: JPY
destinations:
  - name: Tokyo
    lat: not-a-number
    lng: 139.6503
---
`

function makeValidInput(): Map<string, string> {
  return new Map([
    ['trip.trkip', VALID_TRIP_FILE],
    ['2026-04-01.trkip', VALID_DAY_FILE],
  ])
}

function makeDuplicateDateInput(): Map<string, string> {
  const duplicateDay = `---
type: day
format_version: "1.0"
trip: japan-2026
date: 2026-04-01
day_number: 2
items: []
---
`
  return new Map([
    ['trip.trkip', VALID_TRIP_FILE],
    ['2026-04-01.trkip', VALID_DAY_FILE],
    ['2026-04-01-dup.trkip', duplicateDay],
  ])
}

// ---------------------------------------------------------------------------
// FullTrip fixture for conflict tests
// ---------------------------------------------------------------------------

const EXISTING_FULL_TRIP: FullTrip = {
  trip: {
    id: 'japan-2026',
    slug: 'japan-2026',
    format_version: '1.0',
    name: 'Japan 2026 (existing)',
    start_date: '2026-04-01',
    end_date: '2026-04-05',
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
  ],
  days: [],
  items: [],
  bookings: [],
  booking_links: [],
  booking_attachments: [],
  tags: [],
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('ImportService.importTrip()', () => {
  const existsBySlug = vi.fn().mockResolvedValue(false)

  it('happy path — valid input, no existing trip → status success, executeBatch called once, trip returned', async () => {
    const db = makeMockAdapter()
    const findExistingTrip = vi.fn().mockResolvedValue(null)
    const service = new ImportService(db, findExistingTrip, existsBySlug)

    const result = await service.importTrip(makeValidInput())

    expect(result.status).toBe('success')
    if (result.status === 'success') {
      expect(result.trip.slug).toBe('japan-2026')
      expect(result.trip.name).toBe('Japan 2026')
    }
    expect(db.executeBatch).toHaveBeenCalledOnce()
  })

  it('map block input — inserts pins and preserves map extras on the trip row', async () => {
    const db = makeMockAdapter()
    const findExistingTrip = vi.fn().mockResolvedValue(null)
    const service = new ImportService(db, findExistingTrip, existsBySlug)

    const result = await service.importTrip(
      new Map([
        ['trip.trkip', MAP_TRIP_FILE],
        ['2026-04-01.trkip', VALID_DAY_FILE],
      ]),
    )

    expect(result.status).toBe('success')
    expect(db.executeBatch).toHaveBeenCalledOnce()

    const [statements] = (db.executeBatch as ReturnType<typeof vi.fn>).mock
      .calls[0] as [Array<{ sql: string; params: unknown[] }>]

    expect(
      statements.some((stmt) => stmt.sql.startsWith('INSERT INTO pins')),
    ).toBe(true)
    const tripInsert = statements.find((stmt) =>
      stmt.sql.startsWith('INSERT INTO trips'),
    )
    expect(
      tripInsert?.params.some((param) => String(param).includes('"map"')),
    ).toBe(true)
  })

  it('booking input — inserts bookings, links, attachments, and keeps bookings out of trip extra_fields', async () => {
    const db = makeMockAdapter()
    const findExistingTrip = vi.fn().mockResolvedValue(null)
    const noFiles = {
      readAttachment: () =>
        Promise.reject(new DOMException('No file', 'NotFoundError')),
      writeAttachment: vi.fn(),
      deleteAttachment: vi.fn(),
    }
    const service = new ImportService(
      db,
      findExistingTrip,
      existsBySlug,
      noFiles,
    )

    const result = await service.importTrip(
      new Map([
        ['trip.trkip', BOOKING_TRIP_FILE],
        ['2026-04-01.trkip', VALID_DAY_FILE],
      ]),
    )

    expect(result.status).toBe('success')
    const [statements] = (db.executeBatch as ReturnType<typeof vi.fn>).mock
      .calls[0] as [Array<{ sql: string; params: unknown[] }>]

    expect(
      statements.some((stmt) => stmt.sql.startsWith('INSERT INTO bookings')),
    ).toBe(true)
    expect(
      statements.some((stmt) =>
        stmt.sql.startsWith('INSERT INTO booking_item_links'),
      ),
    ).toBe(true)
    expect(
      statements.some((stmt) =>
        stmt.sql.startsWith('INSERT INTO booking_attachments'),
      ),
    ).toBe(true)

    const tripInsert = statements.find((stmt) =>
      stmt.sql.startsWith('INSERT INTO trips'),
    )
    expect(
      tripInsert?.params.some((param) => String(param).includes('"bookings"')),
    ).toBe(false)
  })

  it('parse error — malformed lat value → status error, executeBatch never called', async () => {
    const db = makeMockAdapter()
    const findExistingTrip = vi.fn().mockResolvedValue(null)
    const service = new ImportService(db, findExistingTrip, existsBySlug)

    const input = new Map([['trip.trkip', MALFORMED_TRIP_FILE]])
    const result = await service.importTrip(input)

    expect(result.status).toBe('error')
    if (result.status === 'error') {
      expect(result.errors.length).toBeGreaterThan(0)
    }
    expect(db.executeBatch).not.toHaveBeenCalled()
  })

  it('parse error — no trip file → status error, executeBatch never called', async () => {
    const db = makeMockAdapter()
    const findExistingTrip = vi.fn().mockResolvedValue(null)
    const service = new ImportService(db, findExistingTrip, existsBySlug)

    const input = new Map([['day.trkip', VALID_DAY_FILE]])
    const result = await service.importTrip(input)

    expect(result.status).toBe('error')
    if (result.status === 'error') {
      expect(result.errors.some((e) => e.field === 'folder')).toBe(true)
    }
    expect(db.executeBatch).not.toHaveBeenCalled()
  })

  it('validation error — duplicate dates for an existing trip → status error, executeBatch never called', async () => {
    const db = makeMockAdapter()
    const findExistingTrip = vi.fn().mockResolvedValue(EXISTING_FULL_TRIP)
    const service = new ImportService(db, findExistingTrip, () =>
      Promise.resolve(true),
    )

    const result = await service.importTrip(makeDuplicateDateInput())

    expect(result.status).toBe('error')
    if (result.status === 'error') {
      expect(result.errors.some((e) => e.field === 'days')).toBe(true)
    }
    expect(db.executeBatch).not.toHaveBeenCalled()
  })

  it('slug conflict — trip already exists → status conflict, includes existing FullTrip and incoming TripFolder', async () => {
    const db = makeMockAdapter()
    const findExistingTrip = vi.fn().mockResolvedValue(EXISTING_FULL_TRIP)
    const existsBySlugTrue = vi.fn().mockResolvedValue(true)
    const service = new ImportService(db, findExistingTrip, existsBySlugTrue)

    const result = await service.importTrip(makeValidInput())

    expect(result.status).toBe('conflict')
    if (result.status === 'conflict') {
      expect(result.existing).toEqual(EXISTING_FULL_TRIP)
      expect(result.incoming.trip.slug).toBe('japan-2026')
    }
    expect(findExistingTrip).toHaveBeenCalledWith('japan-2026')
    expect(db.executeBatch).not.toHaveBeenCalled()
  })

  it('warnings collected — parse warnings and validation warnings are merged in result', async () => {
    // Use a day with a date outside the trip range — this triggers a validation warning.
    // The day_number mismatch from the folder parser may also emit a parse warning.
    const outOfRangeDay = `---
type: day
format_version: "1.0"
trip: japan-2026
date: 2026-05-01
day_number: 1
items: []
---
`
    const db = makeMockAdapter()
    const findExistingTrip = vi.fn().mockResolvedValue(null)
    const service = new ImportService(db, findExistingTrip, existsBySlug)

    const input = new Map([
      ['trip.trkip', VALID_TRIP_FILE],
      ['2026-05-01.trkip', outOfRangeDay],
    ])

    const result = await service.importTrip(input)

    // The import must succeed (out-of-range is a warning, not an error)
    expect(result.status).toBe('success')
    if (result.status === 'success') {
      // At least the validation warning about date outside trip range should be present
      expect(result.warnings.length).toBeGreaterThan(0)
      expect(
        result.warnings.some((w) =>
          w.message.includes('before or after the trip'),
        ),
      ).toBe(true)
    }
  })

  it('data inconsistency — existsBySlug true but findExistingTrip null → status error, executeBatch not called', async () => {
    const db = makeMockAdapter()
    const findExistingTrip = vi.fn().mockResolvedValue(null)
    const existsBySlugTrue = vi.fn().mockResolvedValue(true)
    const service = new ImportService(db, findExistingTrip, existsBySlugTrue)

    const result = await service.importTrip(makeValidInput())

    expect(result.status).toBe('error')
    if (result.status === 'error') {
      expect(
        result.errors.some((e) =>
          e.message.includes('could not open your saved trip'),
        ),
      ).toBe(true)
    }
    expect(db.executeBatch).not.toHaveBeenCalled()
  })

  it('atomic failure — executeBatch throws → error propagates uncaught', async () => {
    const db = makeMockAdapter({
      executeBatch: vi.fn().mockRejectedValue(new Error('SQLITE_CONSTRAINT')),
    })
    const findExistingTrip = vi.fn().mockResolvedValue(null)
    const service = new ImportService(db, findExistingTrip, existsBySlug)

    await expect(service.importTrip(makeValidInput())).rejects.toThrow(
      'SQLITE_CONSTRAINT',
    )
  })
})

describe('ImportService.replaceTrip()', () => {
  it('throws on invalid folder — duplicate day dates', async () => {
    const db = makeMockAdapter()
    const findExistingTrip = vi.fn().mockResolvedValue(null)
    const existsBySlug = vi.fn().mockResolvedValue(false)
    const service = new ImportService(db, findExistingTrip, existsBySlug)

    const folder: TripFolder = {
      trip: {
        type: 'trip',
        format_version: '1.0',
        name: 'Japan 2026',
        slug: 'japan-2026',
        start_date: '2026-04-01',
        end_date: '2026-04-05',
        home_currency: 'JPY',
        destinations: [{ name: 'Tokyo', lat: 35.6762, lng: 139.6503 }],
        body: '',
      },
      days: [
        {
          type: 'day',
          format_version: '1.0',
          trip: 'japan-2026',
          date: '2026-04-01',
          day_number: 1,
          items: [],
          body: '',
        },
        {
          type: 'day',
          format_version: '1.0',
          trip: 'japan-2026',
          date: '2026-04-01',
          day_number: 2,
          items: [],
          body: '',
        },
      ],
    }

    await expect(service.replaceTrip('japan-2026', folder)).rejects.toThrow(
      'replaceTrip: validation failed',
    )
    expect(db.executeBatch).not.toHaveBeenCalled()
  })

  it('updates the trip in place in one batch, returns PersistedTrip', async () => {
    const existing: FullTrip = {
      trip: {
        id: 'japan-2026',
        slug: 'japan-2026',
        format_version: '1.0',
        name: 'Old name',
        start_date: '2026-04-01',
        end_date: '2026-04-05',
        home_currency: 'JPY',
        status: 'active',
        body: '',
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      },
      destinations: [],
      days: [],
      items: [],
      tags: [],
    }
    const db = makeMockAdapter()
    const findExistingTrip = vi.fn().mockResolvedValue(existing)
    const existsBySlug = vi.fn().mockResolvedValue(true)
    const service = new ImportService(db, findExistingTrip, existsBySlug)

    const folder: TripFolder = {
      trip: {
        type: 'trip',
        format_version: '1.0',
        name: 'Japan 2026',
        slug: 'japan-2026',
        start_date: '2026-04-01',
        end_date: '2026-04-05',
        home_currency: 'JPY',
        destinations: [{ name: 'Tokyo', lat: 35.6762, lng: 139.6503 }],
        body: '',
      },
      days: [],
    }

    const result = await service.replaceTrip('japan-2026', folder)

    expect(result.slug).toBe('japan-2026')
    expect(result.name).toBe('Japan 2026')

    expect(db.executeBatch).toHaveBeenCalledOnce()
    const [statements] = (db.executeBatch as ReturnType<typeof vi.fn>).mock
      .calls[0] as [Array<{ sql: string }>]

    // The delete of a trip would take its bookings, budget, pins and routes
    const sqls = statements.map((s) => s.sql)
    expect(sqls.some((sql) => sql.startsWith('UPDATE trips SET'))).toBe(true)
    expect(sqls.some((sql) => sql.startsWith('DELETE FROM trips'))).toBe(false)
    expect(result.status).toBe('active')
    expect(result.created_at).toBe(existing.trip.created_at)
  })
})
