import type { SQLInputValue } from 'node:sqlite'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import type { FullTrip } from '@/domains/trip/models/persisted'
import type { BookingType } from '@/domains/booking/models/booking-types'
import { device } from './backup-device'

/** Every detail field of every booking type, and one that no type has. */
const DETAIL_FIELDS = [
  'airline',
  'flight_number',
  'departure_terminal',
  'arrival_terminal',
  'departure_time',
  'arrival_time',
  'seat',
  'cabin_class',
  'property_name',
  'check_in_time',
  'check_out_time',
  'room_type',
  'address',
  'phone',
  'venue',
  'time_slot',
  'ticket_count',
  'special_instructions',
  'restaurant_name',
  'reservation_time',
  'party_size',
  'dietary_notes',
  'unknown',
]

const FIRST_NUMBER = 7_000_001
const MARKER = /mark\.\w+(?:\.\w+)*|\b7\d{6}\b/g

interface Column {
  readonly name: string
  readonly type: string
}

const mark = (...path: string[]): string => ['mark', ...path].join('.')

const extraFields = (table: string): Record<string, unknown> => ({
  skipped: true,
  fixed: true,
  time_zone: mark(table, 'time_zone'),
  link_secret: mark(table, 'link_secret'),
  unknown: { deep: [mark(table, 'unknown')] },
  // The importer keeps the whole map block here too.
  map: { pins: [], tile_regions: [mark(table, 'tile')], poi_cache: {} },
  notes: mark(table, 'extra_notes'),
  attachments: [{ id: mark(table, 'attachment') }],
  details: {
    ...Object.fromEntries(
      DETAIL_FIELDS.map((name) => [name, mark(table, 'details', name)]),
    ),
    custom_fields: { [mark(table, 'custom_key')]: mark(table, 'custom_value') },
  },
})

const place = (name: string) => mark('pins', 'poi_data', name)

/** Columns that need a certain form. All others get a marker by themselves. */
function specialValues(
  bookingType: BookingType,
): Readonly<Record<string, SQLInputValue>> {
  return {
    'items.booked': 1,
    'days.cities': JSON.stringify([mark('days', 'cities')]),
    'pins.source': 'poi',
    'pins.poi_data': JSON.stringify({
      fsq_id: place('fsq_id'),
      name: place('name'),
      categories: [{ id: 1, name: place('category'), icon_url: '' }],
      tips: [{ id: '1', text: place('tip'), created_at: '' }],
      fetched_at: place('fetched_at'),
    }),
    'bookings.type': bookingType,
    'bookings.status': 'confirmed',
    'booking_attachments.kind': 'document',
    'budget_categories.category': 'hotels',
    'plan_snapshots.kind': 'undo',
    'booking_budget_overrides.excluded': 1,
    'booking_budget_overrides.override_category': 'misc',
  }
}

/**
 * Makes a trip where each column of each table holds its own marker. The columns
 * come from the schema, so a column that a later migration adds is in the test.
 */
export async function markedTrip(bookingType: BookingType): Promise<{
  readonly trip: FullTrip
  readonly markersIn: (text: string) => string[]
}> {
  const { db, sql } = await device()
  const special = specialValues(bookingType)
  const numbers = new Map<string, string>()

  const valueOf = (table: string, column: Column, links: Map<string, string>) =>
    special[`${table}.${column.name}`] ??
    links.get(column.name) ??
    (column.name === 'extra_fields'
      ? JSON.stringify(extraFields(table))
      : /INT|REAL/.test(column.type)
        ? markNumber(mark(table, column.name))
        : mark(table, column.name))

  const markNumber = (name: string): number => {
    const value = FIRST_NUMBER + numbers.size
    numbers.set(String(value), name)
    return value
  }

  const tables = sql
    .prepare(
      `SELECT name FROM sqlite_master WHERE type = 'table'
       AND name NOT LIKE 'sqlite_%' AND name != '_migrations'`,
    )
    .all()
    .map((row) => String(row['name']))

  for (const table of tables) {
    const columns = sql
      .prepare(`PRAGMA table_info(${table})`)
      .all()
      .map((row) => ({ name: String(row['name']), type: String(row['type']) }))
    const links = new Map(
      sql
        .prepare(`PRAGMA foreign_key_list(${table})`)
        .all()
        .map((row) => [
          String(row['from']),
          mark(String(row['table']), String(row['to'])),
        ]),
    )
    sql
      .prepare(
        `INSERT INTO ${table} (${columns.map(({ name }) => name).join()})
         VALUES (${columns.map(() => '?').join()})`,
      )
      .run(...columns.map((column) => valueOf(table, column, links)))
  }

  const trip = await new TripRepository(db).findWithEverything(
    mark('trips', 'id'),
  )
  if (!trip) throw new Error('The marked trip is missing')

  return {
    trip,
    markersIn: (text) =>
      [
        ...new Set(
          (text.match(MARKER) ?? []).map((found) =>
            (numbers.get(found) ?? found).replace('mark.', ''),
          ),
        ),
      ].sort(),
  }
}
