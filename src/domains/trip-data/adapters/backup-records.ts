import type { PersistedExchangeRateCache } from '@/domains/budget/models/persisted'
import { FILE_FIELDS } from '@/shared/db/extraFields'
import { fromStoredPoint, toStoredPoint, withoutNoPlace } from '@/shared/point'
import type { TripBackup } from '../repositories/BackupRepository'

export class BackupError extends Error {}

export function check(valid: unknown): asserts valid {
  if (!valid) throw new BackupError('Check the backup file and try again.')
}

type Reader = (value: unknown) => unknown
type Fields = Record<string, Reader>
type Row = Record<string, unknown>

function object(value: unknown): asserts value is Row {
  check(value && typeof value === 'object' && !Array.isArray(value))
}

// A trip file can give a number for a seat or words for a time. Keep the
// value as the device saved it. A list or a record cannot fill one field.
const simple = (value: unknown) =>
  typeof value === 'object' && value !== null ? undefined : value

function fields(names: string, fallback?: string | number | null): Fields {
  const read = (value: unknown) => {
    const field = simple(value)
    return field === undefined ? fallback : field
  }
  return Object.fromEntries(names.split(' ').map((name) => [name, read]))
}

function record<T extends object = Row>(schema: Fields, fromFile = false) {
  const names = Object.keys(schema)
  return (value: unknown): T => {
    object(value)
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

// Only these rows can carry extensions from a trip file.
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

const dictionary = (read: Reader) => (value: unknown) => {
  object(value)
  return Object.fromEntries(
    Object.entries(value).map(([key, field]) => [key, read(field)]),
  )
}

function id(value: unknown) {
  check(typeof value === 'string' && value.length > 0)
  return value
}

const values = list(simple)
const cities = (value: unknown) =>
  Array.isArray(value) ? values(value) : simple(value)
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
  ...fields('country time_zone'),
  ...fields('sort_order', 0),
})

const details = fileRecord({
  ...fields('airline flight_number departure_terminal arrival_terminal'),
  ...fields('departure_time arrival_time seat cabin_class'),
  ...fields('property_name check_in_time check_out_time room_type'),
  ...fields('address phone venue time_slot ticket_count special_instructions'),
  ...fields('restaurant_name reservation_time party_size dietary_notes'),
  custom_fields: optional(dictionary(simple)),
})

const poi = record({
  ...fields('fsq_id name rating price photo_url tips_count fetched_at'),
  categories: optional(list(record(fields('id name icon_url')))),
  hours: optional(record(fields('open_now display'))),
  tips: optional(list(record(fields('id text created_at')))),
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
  poi_data: nullable(poi),
  ...dates,
})
const tile = record({
  ...fields('id trip_id name zoom_min zoom_max pmtiles_url bytes_estimate'),
  ...fields('status downloaded_at expires_at'),
  bbox: optional(values),
})
const map = record({
  pins: optional(list(pin)),
  tile_regions: optional(list(tile)),
  poi_cache: optional(dictionary(poi)),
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
    time_zone: simple,
    ...dates,
    map: optional(map),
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
      ...fields('title time_zone'),
      cities,
    }),
  ),
  items: list(
    fileRecord({
      id,
      day_id: id,
      ...fields('type name', ''),
      ...fields('sort_order', 0),
      ...fields('time_start time_end duration category booked'),
      ...fields('notes time_zone skipped fixed'),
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
  map: optional(map),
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
