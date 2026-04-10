import { describe, it, expect, vi } from 'vitest'
import { ExportService } from '@/domains/trip-data/services/export-service'
import * as folderParser from '@/lib/trkip-format/parser/folder-parser'
import type { FullTrip } from '@/domains/trip/models/persisted'
import type { ComplianceWarning } from '@/lib/trkip-format/obsidian/compliance'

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
    map: {
      pins: [
        {
          id: 'pin-1',
          trip_id: 'japan-2026',
          source: 'poi',
          day_id: null,
          sort_order: null,
          location: {
            lat: 35.7148,
            lng: 139.7967,
            name: 'Senso-ji',
          },
          poi_data: null,
          created_at: '2026-03-26T00:00:00.000Z',
          updated_at: '2026-03-26T00:00:00.000Z',
        },
      ],
      tile_regions: [
        {
          id: 'map-region:japan-2026',
          trip_id: 'japan-2026',
          name: 'Japan 2026',
          bbox: [135, 34, 140, 36],
          zoom_min: 5,
          zoom_max: 12,
          pmtiles_url: 'https://example.com/japan.pmtiles',
          bytes_estimate: 123456,
          status: 'available',
          downloaded_at: '2026-03-26T00:00:00.000Z',
          expires_at: '2026-04-06T00:00:00.000Z',
        },
      ],
      poi_cache: {},
    },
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
  days: [
    {
      id: 'day-001',
      trip_id: 'japan-2026',
      format_version: '1.0',
      date: '2026-04-01',
      day_number: 1,
      body: '',
    },
    {
      id: 'day-002',
      trip_id: 'japan-2026',
      format_version: '1.0',
      date: '2026-04-02',
      day_number: 2,
      body: '',
    },
    {
      id: 'day-003',
      trip_id: 'japan-2026',
      format_version: '1.0',
      date: '2026-04-03',
      day_number: 3,
      body: '',
    },
  ],
  items: [
    {
      id: 'item-001',
      day_id: 'day-001',
      type: 'activity',
      name: 'Visit Temple',
      sort_order: 0,
    },
    {
      id: 'item-002',
      day_id: 'day-002',
      type: 'activity',
      name: 'Explore Markets',
      sort_order: 0,
    },
    {
      id: 'item-003',
      day_id: 'day-003',
      type: 'activity',
      name: 'Museum Visit',
      sort_order: 0,
    },
  ],
  bookings: [
    {
      id: 'ana-nh203',
      trip_id: 'japan-2026',
      type: 'flight',
      status: 'confirmed',
      name: 'ANA NH203',
      confirmation_code: 'ABC123',
      provider: 'ANA',
      date_start: '2026-04-01',
      date_end: '2026-04-01',
      details: {
        airline: 'ANA',
        flight_number: 'NH203',
        departure_time: '10:30',
        arrival_time: '14:00',
        cabin_class: 'economy',
      },
      created_at: '2026-03-26T00:00:00.000Z',
      updated_at: '2026-03-26T00:00:00.000Z',
    },
  ],
  booking_links: [
    {
      booking_id: 'ana-nh203',
      item_id: 'item-001',
    },
  ],
  booking_attachments: [
    {
      id: 'ana-confirmation',
      booking_id: 'ana-nh203',
      kind: 'document',
      filename: 'ana-confirmation.pdf',
      mime_type: 'application/pdf',
      file_path: 'bookings/japan-2026/ana-nh203/ana-confirmation.pdf',
      size_bytes: 1024,
      created_at: '2026-03-26T00:00:00.000Z',
    },
  ],
  pins: [
    {
      id: 'pin-1',
      trip_id: 'japan-2026',
      source: 'poi',
      day_id: null,
      sort_order: null,
      location: {
        lat: 35.7148,
        lng: 139.7967,
        name: 'Senso-ji',
      },
      poi_data: {
        fsq_id: 'fsq-1',
        name: 'Senso-ji',
        categories: [],
        fetched_at: '2026-03-26T00:00:00.000Z',
      },
      created_at: '2026-03-26T00:00:00.000Z',
      updated_at: '2026-03-26T00:00:00.000Z',
    },
  ],
  tags: ['japan', 'food'],
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('ExportService.exportTrip()', () => {
  it('export complete trip — produces trip.trkip and day files', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const service = new ExportService(findWithEverything)

    const result = await service.exportTrip('japan-2026')

    expect(result.files.has('trip.trkip')).toBe(true)
    expect(result.files.has('day-1.trkip')).toBe(true)
    expect(result.files.has('day-2.trkip')).toBe(true)
    expect(result.files.has('day-3.trkip')).toBe(true)
    expect(findWithEverything).toHaveBeenCalledWith('japan-2026')
  })

  it('ExportResult metadata — tripSlug, exportedAt (ISO format), dayCount, itemCount', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const service = new ExportService(findWithEverything)

    const result = await service.exportTrip('japan-2026')

    expect(result.tripSlug).toBe('japan-2026')
    expect(result.exportedAt).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
    )
    expect(result.dayCount).toBe(3)
    expect(result.itemCount).toBe(3)
  })

  it('extension renaming — options.md=true produces .trkip.md keys', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const service = new ExportService(findWithEverything)

    const result = await service.exportTrip('japan-2026', { md: true })

    for (const key of result.files.keys()) {
      expect(key).toMatch(/\.trkip\.md$/)
    }
    expect(result.files.has('trip.trkip.md')).toBe(true)
    expect(result.files.has('day-1.trkip.md')).toBe(true)
  })

  it('day filter — options.days=[1,3] produces only trip.trkip, day-1.trkip, day-3.trkip', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const service = new ExportService(findWithEverything)

    const result = await service.exportTrip('japan-2026', { days: [1, 3] })

    expect(result.files.has('trip.trkip')).toBe(true)
    expect(result.files.has('day-1.trkip')).toBe(true)
    expect(result.files.has('day-3.trkip')).toBe(true)
    expect(result.files.has('day-2.trkip')).toBe(false)
    expect(result.dayCount).toBe(2)
    expect(result.itemCount).toBe(2) // items for days 1 and 3
  })

  it('exports bookings, linked items, and attachment metadata', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const service = new ExportService(findWithEverything)

    const result = await service.exportTrip('japan-2026')
    const tripFile = result.files.get('trip.trkip') ?? ''

    expect(tripFile).toContain('bookings:')
    expect(tripFile).toContain('item_ids:')
    expect(tripFile).toContain('attachments:')
  })

  it('throws on missing trip — findWithEverything returns null → error thrown', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(null)
    const service = new ExportService(findWithEverything)

    await expect(service.exportTrip('nonexistent')).rejects.toThrow(
      'Trip "nonexistent" not found',
    )
  })

  it('verification pass succeeds — options.verify=true with clean data → passed=true, no mismatches', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const service = new ExportService(findWithEverything)

    const result = await service.exportTrip('japan-2026', { verify: true })

    expect(result.verification).toBeDefined()
    expect(result.verification!.passed).toBe(true)
    expect(result.verification!.mismatches).toHaveLength(0)
  })

  it('verification not included when verify option is absent', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const service = new ExportService(findWithEverything)

    const result = await service.exportTrip('japan-2026')

    expect(result.verification).toBeUndefined()
  })

  it('exports the map block when present on the trip record', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const service = new ExportService(findWithEverything)

    const result = await service.exportTrip('japan-2026')

    expect(result.files.get('trip.trkip')).toContain('map:')
    expect(result.files.get('trip.trkip')).toContain('tile_regions:')
    expect(result.files.get('trip.trkip')).toContain('poi_cache:')
  })

  it('exports live pins and stored tile region refs even without a pre-existing trip.map block', async () => {
    const storage = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value)
      },
      removeItem: (key: string) => {
        storage.delete(key)
      },
    })

    globalThis.localStorage.setItem(
      'trkip:map-tiles',
      JSON.stringify({
        regions: {
          'japan-2026': {
            id: 'map-region:japan-2026',
            tripId: 'japan-2026',
            name: 'Japan 2026',
            bbox: [135, 34, 140, 36],
            zoomMin: 5,
            zoomMax: 12,
            pmtilesUrl: 'https://example.com/japan.pmtiles',
            bytesEstimate: 123456,
            status: 'available',
            downloadedAt: '2026-03-26T00:00:00.000Z',
            expiresAt: '2026-04-06T00:00:00.000Z',
          },
        },
      }),
    )

    const findWithEverything = vi.fn().mockResolvedValue({
      ...FULL_TRIP,
      trip: {
        ...FULL_TRIP.trip,
        map: undefined,
      },
    })
    const service = new ExportService(findWithEverything)

    const result = await service.exportTrip('japan-2026')
    const tripFile = result.files.get('trip.trkip') ?? ''

    expect(tripFile).toContain('map:')
    expect(tripFile).toContain('pins:')
    expect(tripFile).toContain('tile_regions:')
    expect(tripFile).toContain('poi_cache:')

    vi.unstubAllGlobals()
  })

  it('verification mismatch detection — corrupted trip name → passed=false with FieldMismatch', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const service = new ExportService(findWithEverything)

    // Mock parseFolder to return a TripFolder with a corrupted trip name,
    // triggering the mismatch-detection branch at export-service.ts:86-92
    const parseSpy = vi.spyOn(folderParser, 'parseFolder').mockReturnValueOnce({
      data: {
        trip: {
          type: 'trip' as const,
          format_version: '1.0',
          name: 'CORRUPTED',
          slug: 'japan-2026',
          start_date: '2026-04-01',
          end_date: '2026-04-03',
          home_currency: 'JPY',
          status: 'planning',
          destinations: [{ name: 'Tokyo', lat: 35.6762, lng: 139.6503 }],
          body: '',
        },
        days: [
          {
            type: 'day' as const,
            format_version: '1.0',
            trip: 'japan-2026',
            date: '2026-04-01',
            day_number: 1,
            items: [],
            body: '',
          },
          {
            type: 'day' as const,
            format_version: '1.0',
            trip: 'japan-2026',
            date: '2026-04-02',
            day_number: 2,
            items: [],
            body: '',
          },
          {
            type: 'day' as const,
            format_version: '1.0',
            trip: 'japan-2026',
            date: '2026-04-03',
            day_number: 3,
            items: [],
            body: '',
          },
        ],
      },
      validation: { errors: [], warnings: [] },
    })

    const result = await service.exportTrip('japan-2026', { verify: true })

    expect(result.verification).toBeDefined()
    expect(result.verification!.passed).toBe(false)
    expect(result.verification!.mismatches).toContainEqual(
      expect.objectContaining({
        file: 'trip.trkip',
        field: 'name',
        expected: 'Japan 2026',
        actual: 'CORRUPTED',
      }),
    )

    parseSpy.mockRestore()
  })
})

// ---------------------------------------------------------------------------
// ExportService compliance integration
// ---------------------------------------------------------------------------

describe('ExportService compliance integration', () => {
  it('md:true applies compliance — complianceWarnings is present (dates in FULL_TRIP trigger date-as-string)', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const service = new ExportService(findWithEverything)

    const result = await service.exportTrip('japan-2026', { md: true })

    // FULL_TRIP has bare date strings (start_date, end_date) that the yaml library
    // serializes unquoted → compliance fires date-as-string warnings
    expect(result.complianceWarnings).toBeDefined()
    expect(Array.isArray(result.complianceWarnings)).toBe(true)
    const warnings = result.complianceWarnings as readonly ComplianceWarning[]
    expect(warnings.length).toBeGreaterThanOrEqual(1)
  })

  it('md:false skips compliance — complianceWarnings is undefined', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const service = new ExportService(findWithEverything)

    const result = await service.exportTrip('japan-2026')

    expect(result.complianceWarnings).toBeUndefined()
  })

  it('dirty data triggers warnings — trip name with # produces quoted-special-chars warning', async () => {
    const DIRTY_TRIP: FullTrip = {
      ...FULL_TRIP,
      bookings: [],
      booking_links: [],
      booking_attachments: [],
      trip: { ...FULL_TRIP.trip, name: 'Japan #1 Trip 2026' },
    }
    const findWithEverything = vi.fn().mockResolvedValue(DIRTY_TRIP)
    const service = new ExportService(findWithEverything)

    const result = await service.exportTrip('japan-2026', { md: true })

    expect(result.complianceWarnings).toBeDefined()
    const warnings = result.complianceWarnings as readonly ComplianceWarning[]
    expect(warnings.length).toBeGreaterThanOrEqual(1)
    expect(
      warnings.some(
        (w) => w.rule === 'quoted-special-chars' && w.field === 'name',
      ),
    ).toBe(true)
  })

  it('md:true + verify:true — compliance runs and verification still passes', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const service = new ExportService(findWithEverything)
    const result = await service.exportTrip('japan-2026', {
      md: true,
      verify: true,
    })
    expect(result.verification).toBeDefined()
    expect(result.verification!.passed).toBe(true)
    expect(result.complianceWarnings).toBeDefined()
  })
})
