import { describe, it, expect } from 'vitest'
import {
  buildInsert,
  buildUpdate,
  buildInsertStatements,
  buildReplaceStatements,
} from '@/domains/trip-data/builders/statement-builder'
import {
  tripToRow,
  destToRow,
  dayToRow,
  itemToRow,
} from '@/domains/trip-data/mappers/row-fns'
import { pinToRow } from '@/domains/map/mappers/pin-row-fns'
import type { MappedEntities } from '@/domains/trip-data/types/import-types'
import type {
  PersistedTrip,
  PersistedDestination,
  PersistedDay,
} from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedPin } from '@/domains/map/models/persisted'

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const sampleTrip: PersistedTrip = {
  id: 'japan-2026',
  slug: 'japan-2026',
  format_version: '1.0',
  name: 'Japan 2026',
  start_date: '2026-04-01',
  end_date: '2026-04-05',
  home_currency: 'JPY',
  status: 'planning',
  body: '',
  created_at: '2026-03-26T00:00:00.000Z',
  updated_at: '2026-03-26T00:00:00.000Z',
}

const sampleDest: PersistedDestination = {
  id: 'dest-001',
  trip_id: 'japan-2026',
  name: 'Tokyo',
  lat: 35.6762,
  lng: 139.6503,
  sort_order: 0,
}

const sampleDay: PersistedDay = {
  id: 'japan-2026/2026-04-01-abc123',
  trip_id: 'japan-2026',
  format_version: '1.0',
  date: '2026-04-01',
  day_number: 1,
  body: '',
}

const sampleItem: PersistedItem = {
  id: 'visit-temple',
  day_id: 'japan-2026/2026-04-01-abc123',
  type: 'activity',
  name: 'Visit Temple',
  sort_order: 0,
}

const samplePin: PersistedPin = {
  id: 'poi-pin',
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
}

const fullEntities: MappedEntities = {
  trip: sampleTrip,
  destinations: [sampleDest],
  days: [sampleDay],
  items: [sampleItem],
  bookings: [],
  booking_links: [],
  booking_attachments: [],
  pins: [samplePin],
  tags: ['culture'],
}

const minimalEntities: MappedEntities = {
  trip: sampleTrip,
  destinations: [sampleDest],
  days: [],
  items: [],
  bookings: [],
  booking_links: [],
  booking_attachments: [],
  pins: [],
  tags: [],
}

const bookingEntities: MappedEntities = {
  trip: sampleTrip,
  destinations: [sampleDest],
  days: [sampleDay],
  items: [sampleItem],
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
      item_ids: ['visit-temple'],
      attachments: [
        {
          id: 'ana-confirmation',
          kind: 'document',
          filename: 'ana-confirmation.pdf',
          mime_type: 'application/pdf',
          file_path: 'bookings/japan-2026/ana-nh203/ana-confirmation.pdf',
          size_bytes: 1024,
          created_at: '2026-03-26T00:00:00.000Z',
        },
      ],
      created_at: '2026-03-26T00:00:00.000Z',
      updated_at: '2026-03-26T00:00:00.000Z',
    },
  ],
  booking_links: [
    {
      booking_id: 'ana-nh203',
      item_id: 'visit-temple',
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
  pins: [samplePin],
  tags: ['culture'],
}

// ---------------------------------------------------------------------------
// buildInsertStatements
// ---------------------------------------------------------------------------

describe('buildInsertStatements()', () => {
  it.each(['', 'Name', 'line2', 'two words', 'short-name'])(
    'rejects the column "%s" on insert and update',
    (column) => {
      const row = { id: 'sample', [column]: 'text' }
      expect(() => buildInsert('trips', row)).toThrow()
      expect(() => buildUpdate('trips', row)).toThrow()
    },
  )

  it('writes just the four fields of a booking budget choice', () => {
    const rows = buildInsertStatements({
      ...minimalEntities,
      booking_budget_overrides: [
        {
          booking_id: 'sample-flight-out',
          excluded: 0,
          override_category: null,
          updated_at: '',
          note: 'extra',
        },
      ],
    })
    expect(rows.at(-1)).toEqual({
      sql: 'INSERT INTO booking_budget_overrides (booking_id, excluded, override_category, updated_at) VALUES (?, ?, ?, ?)',
      params: ['sample-flight-out', 0, null, ''],
    })
  })

  it('produces one statement per entity: 1 trip + 1 dest + 1 day + 1 item + 1 pin + 1 tag = 6', () => {
    const stmts = buildInsertStatements(fullEntities)
    expect(stmts).toHaveLength(6)
  })

  it('every statement starts with INSERT INTO', () => {
    const stmts = buildInsertStatements(fullEntities)
    for (const stmt of stmts) {
      expect(stmt.sql.trimStart()).toMatch(/^INSERT INTO /)
    }
  })

  it('params arrays carry correct values for trip row', () => {
    const stmts = buildInsertStatements(fullEntities)
    const tripStmt = stmts[0]
    const expectedRow = tripToRow(sampleTrip)
    expect(tripStmt.params).toEqual(Object.values(expectedRow))
  })

  it('produces only trip + destination statements when days/items/tags are absent', () => {
    const stmts = buildInsertStatements(minimalEntities)
    // 1 trip + 1 dest = 2
    expect(stmts).toHaveLength(2)
    expect(stmts[0].sql).toContain('trips')
    expect(stmts[1].sql).toContain('destinations')
  })

  it('includes booking rows, links, and attachment rows when bookings are present', () => {
    const stmts = buildInsertStatements(bookingEntities)
    expect(
      stmts.some((stmt) => stmt.sql.includes('INSERT INTO bookings')),
    ).toBe(true)
    expect(
      stmts.some((stmt) => stmt.sql.includes('INSERT INTO booking_item_links')),
    ).toBe(true)
    expect(
      stmts.some((stmt) =>
        stmt.sql.includes('INSERT INTO booking_attachments'),
      ),
    ).toBe(true)
  })

  it('column order in trip INSERT matches tripToRow() key order', () => {
    const stmts = buildInsertStatements(fullEntities)
    const tripStmt = stmts[0]
    const expectedColumns = Object.keys(tripToRow(sampleTrip)).join(', ')
    expect(tripStmt.sql).toContain(`(${expectedColumns})`)
  })

  it('column order in destination INSERT matches destToRow() key order', () => {
    const stmts = buildInsertStatements(fullEntities)
    const destStmt = stmts[1]
    const expectedColumns = Object.keys(destToRow(sampleDest)).join(', ')
    expect(destStmt.sql).toContain(`(${expectedColumns})`)
  })

  it('column order in day INSERT matches dayToRow() key order', () => {
    const stmts = buildInsertStatements(fullEntities)
    const dayStmt = stmts[2]
    const expectedColumns = Object.keys(dayToRow(sampleDay)).join(', ')
    expect(dayStmt.sql).toContain(`(${expectedColumns})`)
  })

  it('column order in item INSERT matches itemToRow() key order', () => {
    const stmts = buildInsertStatements(fullEntities)
    const itemStmt = stmts[3]
    const expectedColumns = Object.keys(itemToRow(sampleItem)).join(', ')
    expect(itemStmt.sql).toContain(`(${expectedColumns})`)
  })

  it('column order in pin INSERT matches pinToRow() key order', () => {
    const stmts = buildInsertStatements(fullEntities)
    const pinStmt = stmts[4]
    const expectedColumns = Object.keys(pinToRow(samplePin)).join(', ')
    expect(pinStmt.sql).toContain(`(${expectedColumns})`)
  })

  it('tag statements target trip_tags with (trip_id, tag) columns', () => {
    const stmts = buildInsertStatements(fullEntities)
    const tagStmt = stmts[5]
    expect(tagStmt.sql).toBe(
      'INSERT INTO trip_tags (trip_id, tag) VALUES (?, ?)',
    )
    expect(tagStmt.params).toEqual(['japan-2026', 'culture'])
  })

  it('tag params use trip.id, not trip.slug, as trip_id', () => {
    // trip.id === trip.slug in fixtures; verify the value is correct regardless
    const stmts = buildInsertStatements(fullEntities)
    const tagStmt = stmts[5]
    expect(tagStmt.params[0]).toBe(sampleTrip.id)
  })

  it('statement ordering: trip first, then destinations, then days, then items, then tags', () => {
    const stmts = buildInsertStatements(fullEntities)
    expect(stmts[0].sql).toContain('INSERT INTO trips')
    expect(stmts[1].sql).toContain('INSERT INTO destinations')
    expect(stmts[2].sql).toContain('INSERT INTO days')
    expect(stmts[3].sql).toContain('INSERT INTO items')
    expect(stmts[4].sql).toContain('INSERT INTO pins')
    expect(stmts[5].sql).toContain('INSERT INTO trip_tags')
  })

  it('handles multiple destinations in sort order', () => {
    const dest2: PersistedDestination = {
      id: 'dest-002',
      trip_id: 'japan-2026',
      name: 'Osaka',
      lat: 34.6937,
      lng: 135.5023,
      sort_order: 1,
    }
    const entities: MappedEntities = {
      ...minimalEntities,
      destinations: [sampleDest, dest2],
    }
    const stmts = buildInsertStatements(entities)
    // 1 trip + 2 dests = 3
    expect(stmts).toHaveLength(3)
    expect(stmts[1].params[0]).toBe('dest-001')
    expect(stmts[2].params[0]).toBe('dest-002')
  })

  it('handles multiple tags', () => {
    const entities: MappedEntities = {
      ...minimalEntities,
      tags: ['culture', 'food', 'nature'],
    }
    const stmts = buildInsertStatements(entities)
    // 1 trip + 1 dest + 3 tags = 5
    expect(stmts).toHaveLength(5)
    const tagStmts = stmts.slice(2)
    expect(tagStmts.map((s) => s.params[1])).toEqual([
      'culture',
      'food',
      'nature',
    ])
  })
})

// ---------------------------------------------------------------------------
// buildReplaceStatements
// ---------------------------------------------------------------------------

describe('buildReplaceStatements()', () => {
  it('starts with DELETE statements before any INSERT', () => {
    const stmts = buildReplaceStatements('japan-2026', fullEntities)
    const deletes = stmts.filter((s) => s.sql.startsWith('DELETE'))
    const firstInsertIndex = stmts.findIndex((s) => s.sql.startsWith('INSERT'))
    expect(deletes).toHaveLength(10)
    expect(firstInsertIndex).toBe(10)
  })

  it('DELETE statements respect FK order: tags → pins → bookings → items → days → destinations → budget_plans → trips', () => {
    const stmts = buildReplaceStatements('japan-2026', fullEntities)
    expect(stmts[0].sql).toMatch(/DELETE FROM trip_tags/)
    expect(stmts[1].sql).toMatch(/DELETE FROM pins/)
    expect(stmts[2].sql).toMatch(/DELETE FROM booking_attachments/)
    expect(stmts[3].sql).toMatch(/DELETE FROM booking_item_links/)
    expect(stmts[4].sql).toMatch(/DELETE FROM bookings/)
    expect(stmts[5].sql).toMatch(/DELETE FROM items/)
    expect(stmts[6].sql).toMatch(/DELETE FROM days/)
    expect(stmts[7].sql).toMatch(/DELETE FROM destinations/)
    expect(stmts[8].sql).toMatch(/DELETE FROM budget_plans/)
    expect(stmts[9].sql).toMatch(/DELETE FROM trips/)
  })

  it('all DELETE params use the provided slug', () => {
    const slug = 'japan-2026'
    const stmts = buildReplaceStatements(slug, fullEntities)
    const deletes = stmts.slice(0, 10)
    for (const stmt of deletes) {
      expect(stmt.params[0]).toBe(slug)
    }
  })

  it('items DELETE uses a subquery referencing days.trip_id', () => {
    const stmts = buildReplaceStatements('japan-2026', fullEntities)
    expect(stmts[5].sql).toContain('SELECT id FROM days WHERE trip_id = ?')
  })

  it('INSERT statements follow the DELETEs and match buildInsertStatements output', () => {
    const slug = 'japan-2026'
    const stmts = buildReplaceStatements(slug, fullEntities)
    const insertPart = stmts.slice(10)
    const expected = buildInsertStatements(fullEntities)
    expect(insertPart).toEqual(expected)
  })

  it('total count = 10 DELETEs + insert count', () => {
    const insertCount = buildInsertStatements(fullEntities).length
    const stmts = buildReplaceStatements('japan-2026', fullEntities)
    expect(stmts).toHaveLength(10 + insertCount)
  })

  it('uses slug param for trips DELETE (WHERE id = ?)', () => {
    const stmts = buildReplaceStatements('japan-2026', fullEntities)
    const tripsDelete = stmts[9]
    expect(tripsDelete.sql).toBe('DELETE FROM trips WHERE id = ?')
    expect(tripsDelete.params[0]).toBe('japan-2026')
  })
})
