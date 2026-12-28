import type { PersistedExchangeRateCache } from '@/domains/budget/models/persisted'
import { FILE_FIELDS } from '@/shared/db/extraFields'
import { fromStoredPoint, toStoredPoint, withoutNoPlace } from '@/shared/point'
import type { TripBackup } from '../repositories/BackupRepository'

const UNREADABLE =
  'Tabiki cannot read this file as a backup. Nothing changed on this device.'

export class BackupError extends Error {
  constructor(message = UNREADABLE) {
    super(message)
  }
}

export function check(valid: unknown): asserts valid {
  if (!valid) throw new BackupError()
}

type Reader = (value: unknown) => unknown
type Fields = Record<string, Reader>
type Row = Record<string, unknown>

const isRow = (value: unknown): value is Row =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

// A trip file can give a number for a seat or words for a time. Keep the
// value as the device saved it. A list or a record cannot fill one field.
const simple = (value: unknown) =>
  typeof value === 'object' && value !== null ? undefined : value

// Some trip fields live in JSON columns, including cities and booking details.
// A trip file can give them lists and objects. Keep their contents intact.
const json = (value: unknown) => value
const named = (names: string, read: Reader): Fields =>
  Object.fromEntries(names.split(' ').map((name) => [name, read]))
const jsonFields = (names: string) => named(names, json)

function fields(names: string, fallback?: string | number | null): Fields {
  return named(names, (value) => {
    const field = simple(value)
    return field === undefined ? fallback : field
  })
}

function record<T extends object = Row>(schema: Fields, fromFile = false) {
  const names = Object.keys(schema)
  return (value: unknown): T => {
    check(isRow(value))
    const row: Row = {}
    const extra: Row | undefined = fromFile ? Object.create(null) : undefined
    // Reserve the place of a known field among the trip file extensions.
    // This keeps the original order when we write the JSON column again.
    for (const name of new Set([...Object.keys(value), ...names])) {
      if (Object.hasOwn(schema, name)) {
        const field = schema[name](value[name])
        if (field === undefined) continue
        row[name] = field
        if (extra) extra[name] = undefined
      } else if (extra) extra[name] = value[name]
    }
    if (extra) Object.assign(row, { [FILE_FIELDS]: extra })
    return row as T
  }
}

// Only plain columns need a simple value. Named JSON fields and all
// other fields from the trip file keep the value that the device saved.
const fileRecord = <T extends object = Row>(schema: Fields) =>
  record<T>(schema, true)

const optional = (read: Reader) => (value: unknown) =>
  value == null ? value : read(value)
const nullable = (read: Reader) => (value: unknown) =>
  value == null ? null : read(value)

const list =
  <T>(read: (value: unknown) => T) =>
  (value: unknown): T[] => {
    check(Array.isArray(value))
    return value.map(read).filter((entry) => entry !== undefined)
  }

function id(value: unknown) {
  check(typeof value === 'string' && value.length > 0)
  return value
}

const values = list(simple)
const dates = fields('created_at updated_at', '')
const place = fields('name address place_id')
const coordinate = (bound: number) => (value: unknown) =>
  typeof value === 'number' && Math.abs(value) <= bound ? value : undefined
const point = { lat: coordinate(90), lng: coordinate(180) }
const location = record<NonNullable<TripBackup['items'][number]['location']>>({
  ...place,
  ...point,
})
const destination = fileRecord<TripBackup['destinations'][number]>({
  id,
  trip_id: id,
  ...fields('name', ''),
  ...point,
  ...fields('country'),
  ...jsonFields('time_zone'),
  ...fields('sort_order', 0),
})

const details = fileRecord({
  ...jsonFields('airline flight_number departure_terminal arrival_terminal'),
  ...jsonFields('departure_time arrival_time seat cabin_class'),
  ...jsonFields('property_name check_in_time check_out_time room_type'),
  ...jsonFields('address phone venue time_slot ticket_count'),
  ...jsonFields('special_instructions restaurant_name reservation_time'),
  ...jsonFields('party_size dietary_notes custom_fields'),
})

const pin = record({
  id,
  trip_id: id,
  day_id: nullable(id),
  ...fields('source', 'user'),
  ...fields('sort_order', null),
  location(value) {
    const named = location(value)
    // A pin needs both numbers in the database. Zero, zero means no place.
    return { ...named, ...toStoredPoint(named) }
  },
  poi_data: (value) => (isRow(value) ? value : null),
  ...dates,
})

const positions = list((value) => {
  check(Array.isArray(value))
  const [lng, lat] = value
  if (point.lng(lng) !== undefined && point.lat(lat) !== undefined)
    return [lng, lat]
})
const geometry = record({
  type: simple,
  coordinates: positions,
  ends: optional(positions),
})

export const readRates = list(
  record<PersistedExchangeRateCache>({
    ...fields('base_currency target_currency fetched_at', ''),
    ...fields('rate', 0),
  }),
)

export const readRecords = record<TripBackup>({
  trip: fileRecord({
    id,
    slug: id,
    ...fields('format_version name start_date end_date home_currency body', ''),
    ...fields('status', 'planning'),
    ...dates,
    ...jsonFields('time_zone map'),
  }),
  destinations: list((value) => {
    const { lat, lng, ...rest } = destination(value)
    return { ...rest, ...fromStoredPoint(toStoredPoint({ lat, lng })) }
  }),
  days: list(
    fileRecord({
      id,
      trip_id: id,
      ...fields('format_version body', ''),
      date: simple,
      ...fields('day_number', 0),
      ...fields('title'),
      ...jsonFields('time_zone cities'),
    }),
  ),
  items: list(
    fileRecord({
      id,
      day_id: id,
      ...fields('type name', ''),
      ...fields('sort_order', 0),
      ...fields('time_start time_end duration category booked'),
      ...jsonFields('notes time_zone skipped fixed'),
      location: optional((value) => withoutNoPlace(location(value))),
      cost: optional(record(fields('amount currency'))),
    }),
  ),
  bookings: list(
    fileRecord({
      id,
      trip_id: id,
      ...fields('name', ''),
      ...fields('type', 'generic'),
      ...fields('status', 'pending'),
      ...fields('confirmation_code provider date_start date_end'),
      ...fields('cost_amount cost_currency notes'),
      details,
      ...dates,
    }),
  ),
  booking_links: list(record({ booking_id: id, item_id: id })),
  booking_attachments: list(
    record({
      id,
      booking_id: id,
      ...fields('kind filename mime_type created_at', ''),
      file_path: id,
      thumbnail_path: simple,
      size_bytes: simple,
    }),
  ),
  pins: list(pin),
  tags: values,
  map: optional(record({ pins: json, tile_regions: json, poi_cache: json })),
  budget_plan: optional(
    record({
      id,
      trip_id: id,
      ...fields('home_currency', ''),
      ...fields('total_amount', 0),
      ...dates,
    }),
  ),
  budget_categories: optional(
    list(
      record({
        id,
        plan_id: id,
        ...fields('category currency', ''),
        ...fields('allocated_amount', 0),
      }),
    ),
  ),
  overrides: list(
    record({
      booking_id: id,
      ...fields('excluded', 0),
      ...fields('override_category', null),
      ...fields('updated_at', ''),
    }),
  ),
  routes: list(
    record({
      id,
      trip_id: id,
      from_item_id: id,
      to_item_id: id,
      from_day_id: id,
      to_day_id: id,
      ...fields('mode source', ''),
      ...fields('mode_override distance_m duration_s cross_day stale', 0),
      geometry: nullable(geometry),
      ...dates,
    }),
  ),
} satisfies Record<keyof TripBackup, Reader>)
