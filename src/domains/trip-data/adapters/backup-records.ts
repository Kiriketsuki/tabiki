import {
  isBookingStatus,
  isBookingType,
} from '@/domains/booking/models/booking-types'
import { isBudgetCategory } from '@/domains/budget/models/budget-types'
import type { PersistedExchangeRateCache } from '@/domains/budget/models/persisted'
import {
  isValidDate,
  isValidItemType,
  isValidTime,
  isValidTripStatus,
} from '@/lib/trkip-format/validator/utils'
import { FILE_FIELDS } from '@/shared/db/extraFields'
import { fromStoredPoint, toStoredPoint, withoutNoPlace } from '@/shared/point'
import { SAVED_TIME } from '@/shared/ui/saved-time'
import type { TripBackup } from '../repositories/BackupRepository'

export class BackupError extends Error {}

export function check(valid: unknown): asserts valid {
  if (!valid) throw new BackupError('Check the backup file and try again.')
}

type Reader = (value: unknown) => unknown

function object(value: unknown): asserts value is Record<string, unknown> {
  check(value && typeof value === 'object' && !Array.isArray(value))
}

/** Only the field names in this list can become properties of the record. */
function record<T extends object>(
  fields: { [K in keyof T]-?: Reader },
  fromFile = false,
) {
  const schema = Object.entries<Reader>(fields)
  return (value: unknown): T => {
    object(value)
    const result: Record<string, unknown> = {}
    for (const [name, read] of schema) {
      const field = read(value[name])
      if (field !== undefined) result[name] = field
    }
    if (fromFile) {
      const extra = Object.entries(value).filter(
        ([name]) => !Object.hasOwn(fields, name),
      )
      Object.assign(result, { [FILE_FIELDS]: Object.fromEntries(extra) })
    }
    return result as T
  }
}

// Trips, days, stops, destinations and bookings can carry data from a trip file.
const fileRecord = <T extends object>(fields: { [K in keyof T]-?: Reader }) =>
  record<T>(fields, true)

const list =
  <T>(read: (value: unknown) => T) =>
  (value: unknown): T[] => {
    check(Array.isArray(value))
    return value.map(read)
  }

const dictionary = (read: Reader) => (value: unknown) => {
  object(value)
  return Object.fromEntries(
    Object.entries(value).map(([key, field]) => [key, read(field)]),
  )
}

const optional = (read: Reader) => (value: unknown) =>
  value == null ? value : read(value)
const nullable = (read: Reader) => (value: unknown) =>
  value == null ? null : read(value)
const accept = (valid: (value: unknown) => boolean) => (value: unknown) => {
  check(valid(value))
  return value
}
const oneOf = (...choices: unknown[]) =>
  accept((value) => choices.includes(value))
const text = accept((value) => typeof value === 'string')
const id = accept((value) => typeof value === 'string' && value.length > 0)
const number = accept(Number.isFinite)
const integer = accept(Number.isSafeInteger)
const flag = oneOf(true, false)
const words = optional(text)
const dates = { created_at: text, updated_at: text }
const latitude = (n: unknown) => typeof n === 'number' && Math.abs(n) <= 90
const longitude = (n: unknown) => typeof n === 'number' && Math.abs(n) <= 180
const lat = accept(latitude)
const lng = accept(longitude)
const place = { name: words, address: words, place_id: words }
const time = optional(
  accept((v) => typeof v === 'string' && (!v || isValidTime(v))),
)

// Older bookings can hold a date, a time, or both, with seconds and a zone.
const moment = optional(
  accept((value) => {
    if (typeof value !== 'string') return false
    if (!value || isValidDate(value)) return true
    const separator = value.search(/[T ]/)
    if (separator >= 0 && !isValidDate(value.slice(0, separator))) return false
    const saved = SAVED_TIME.exec(value.slice(separator + 1))
    return !!saved && isValidTime(saved[1].padStart(5, '0'))
  }),
)

// A trip file can give 23:50 as 2350. Some hotels write "from 3 pm".
const bookingTime = (read: Reader) => (value: unknown) => {
  if (typeof value !== 'number') return read(value)
  const digits = String(value).padStart(4, '0')
  check(isValidTime(digits.slice(0, -2) + ':' + digits.slice(-2)))
  return value
}
const details = fileRecord({
  airline: words,
  flight_number: words,
  departure_terminal: words,
  arrival_terminal: words,
  departure_time: bookingTime(moment),
  arrival_time: bookingTime(moment),
  seat: words,
  cabin_class: words,
  property_name: words,
  check_in_time: bookingTime(words),
  check_out_time: bookingTime(words),
  room_type: words,
  address: words,
  phone: words,
  venue: words,
  time_slot: words,
  ticket_count: optional(integer),
  special_instructions: words,
  restaurant_name: words,
  reservation_time: bookingTime(moment),
  party_size: optional(integer),
  dietary_notes: words,
  custom_fields: optional(dictionary(text)),
})

const poi = record({
  fsq_id: text,
  name: text,
  categories: list(record({ id: number, name: text, icon_url: text })),
  rating: optional(number),
  price: optional(number),
  hours: optional(record({ open_now: flag, display: text })),
  photo_url: words,
  tips_count: optional(number),
  tips: optional(list(record({ id, text, created_at: text }))),
  fetched_at: text,
})
const pin = record({
  id,
  trip_id: id,
  source: oneOf('user', 'poi', 'itinerary'),
  day_id: nullable(id),
  sort_order: nullable(integer),
  location: record({ lat, lng, ...place }),
  poi_data: nullable(poi),
  ...dates,
})
const map = record({
  pins: list(pin),
  tile_regions: list(
    record({
      id,
      trip_id: words,
      name: words,
      bbox: accept(
        (v) => Array.isArray(v) && v.length === 4 && v.every(Number.isFinite),
      ),
      zoom_min: optional(number),
      zoom_max: optional(number),
      pmtiles_url: words,
      bytes_estimate: optional(number),
      status: words,
      downloaded_at: words,
      expires_at: words,
    }),
  ),
  poi_cache: dictionary(poi),
})

const position = (v: unknown) =>
  Array.isArray(v) && v.length === 2 && longitude(v[0]) && latitude(v[1])
const geometry = record({
  type: oneOf('LineString'),
  coordinates: list(accept(position)),
  ends: optional(
    accept((v) => Array.isArray(v) && v.length === 2 && v.every(position)),
  ),
})

export const readRates = list(
  record<PersistedExchangeRateCache>({
    base_currency: text,
    target_currency: text,
    rate: number,
    fetched_at: text,
  }),
)

const destination = fileRecord<TripBackup['destinations'][number]>({
  id,
  trip_id: id,
  name: text,
  lat: optional(lat),
  lng: optional(lng),
  country: words,
  sort_order: integer,
  time_zone: words,
})
const location = record<NonNullable<TripBackup['items'][number]['location']>>({
  ...place,
  name: text,
  lat: optional(lat),
  lng: optional(lng),
})

export const readRecords = record<TripBackup>({
  trip: fileRecord<TripBackup['trip']>({
    id,
    slug: id,
    format_version: text,
    name: text,
    start_date: text,
    end_date: text,
    home_currency: text,
    status: accept((v) => typeof v === 'string' && isValidTripStatus(v)),
    body: text,
    ...dates,
    time_zone: words,
    map: optional(map),
  }),
  destinations: list((value) => {
    const { lat, lng, ...rest } = destination(value)
    return { ...rest, ...fromStoredPoint(toStoredPoint({ lat, lng })) }
  }),
  days: list(
    fileRecord<TripBackup['days'][number]>({
      id,
      trip_id: id,
      format_version: text,
      date: text,
      day_number: integer,
      title: words,
      cities: optional(list(text)),
      body: text,
      time_zone: words,
    }),
  ),
  items: list(
    fileRecord<TripBackup['items'][number]>({
      id,
      day_id: id,
      type: accept((v) => typeof v === 'string' && isValidItemType(v)),
      name: text,
      time_start: time,
      time_end: time,
      duration: optional(number),
      location: optional((value) => withoutNoPlace(location(value))),
      cost: optional(record({ amount: number, currency: text })),
      category: words,
      booked: optional(flag),
      sort_order: integer,
      notes: words,
      time_zone: words,
      skipped: optional(flag),
      fixed: optional(flag),
    }),
  ),
  bookings: list(
    fileRecord<TripBackup['bookings'][number]>({
      id,
      trip_id: id,
      type: accept(isBookingType),
      status: accept(isBookingStatus),
      name: text,
      confirmation_code: words,
      provider: words,
      date_start: moment,
      date_end: moment,
      cost_amount: optional(number),
      cost_currency: words,
      notes: words,
      details,
      ...dates,
    }),
  ),
  booking_links: list(record({ booking_id: id, item_id: id })),
  booking_attachments: list(
    record({
      id,
      booking_id: id,
      kind: oneOf('document', 'photo'),
      filename: text,
      mime_type: text,
      file_path: id,
      thumbnail_path: words,
      size_bytes: integer,
      created_at: text,
    }),
  ),
  pins: list(pin),
  tags: list(text),
  map: optional(map),
  budget_plan: optional(
    record({
      id,
      trip_id: id,
      home_currency: text,
      total_amount: number,
      ...dates,
    }),
  ),
  budget_categories: optional(
    list(
      record({
        id,
        plan_id: id,
        category: accept(isBudgetCategory),
        allocated_amount: number,
        currency: text,
      }),
    ),
  ),
  overrides: list(
    record({
      booking_id: id,
      excluded: oneOf(0, 1),
      override_category: nullable(accept(isBudgetCategory)),
      updated_at: text,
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
      mode: oneOf('walk', 'drive', 'transit', 'flight', 'cycle'),
      mode_override: flag,
      distance_m: number,
      duration_s: number,
      geometry: nullable(geometry),
      source: oneOf('ors', 'haversine'),
      cross_day: flag,
      stale: flag,
      ...dates,
    }),
  ),
})
