import type { FullTrip, PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedPin } from '@/domains/map/models/persisted'
import type {
  PersistedBooking,
  PersistedBookingItemLink,
} from '@/domains/booking/models/persisted'
import {
  FORMAT_VERSION,
  type Booking,
  type BookingDetails,
  type BookingType,
  type Cost,
  type Day,
  type Destination,
  type Item,
  type Location,
  type MapPin,
  type Trip,
  type TripFolder,
  type TrkipBudgetCategoryAllocation,
  type TrkipBudgetPlan,
} from '@/lib/trkip-format'
import { NO_CURRENCY } from '@/domains/sharing/models/followed-trip'
import type { PersistedBookingBudgetOverride } from '@/domains/budget/models/persisted'
import { reverseMapBookingBudget } from '@/domains/budget/mappers/booking-budget'
import { cleanName, NAME_FIELD } from '@/domains/sharing/planner-name'
import { createCodeFilter } from './booking-codes'

/** What the planner chose to share on top of the plan, the places and the times. */
export interface ShareSwitches {
  readonly bookingCodes: boolean
  readonly costs: boolean
  /** The notes of the trip, of a day and of a stop. */
  readonly notes: boolean
  /** The group reads it in place of "your planner". */
  readonly plannerName?: string
}

/**
 * - `text`: a person can write anything here, so the code filter reads it
 * - `time`: a date or a time. Any other text goes through the code filter
 * - `id`: links parts of the trip. An id with a code gets another name
 * - `word`: one of a few fixed words of the app
 */
type Kind = 'text' | 'time' | 'id' | 'word' | 'number' | 'boolean'
type FieldList = Readonly<Record<string, Kind>>

/** Hides the codes when the switch for booking codes is off. */
interface CodeFilter {
  readonly text: (value: string) => string
  readonly id: (value: string) => string
}

// The lists below are the only way into the shared copy. The server and each person
// with the link get these fields. A field that is on no list stays on the phone.
// Section 5 of the share link design explains the choice.

const TRIP_FIELDS: FieldList = {
  name: 'text',
  slug: 'id',
  start_date: 'time',
  end_date: 'time',
}

const DESTINATION_FIELDS: FieldList = {
  name: 'text',
  lat: 'number',
  lng: 'number',
  country: 'text',
  time_zone: 'text',
}

const DAY_FIELDS: FieldList = {
  date: 'time',
  day_number: 'number',
  title: 'text',
}

const STOP_FIELDS: FieldList = {
  id: 'id',
  type: 'word',
  name: 'text',
  time_start: 'time',
  time_end: 'time',
  duration: 'number',
  category: 'text',
  booked: 'boolean',
  skipped: 'boolean',
}

const PLACE_FIELDS: FieldList = {
  name: 'text',
  address: 'text',
  lat: 'number',
  lng: 'number',
}

const PIN_FIELDS: FieldList = {
  id: 'id',
  source: 'word',
  sort_order: 'number',
}

const BOOKING_FIELDS: FieldList = {
  id: 'id',
  type: 'word',
  status: 'word',
  name: 'text',
  provider: 'text',
  date_start: 'time',
  date_end: 'time',
}

const DETAIL_FIELDS: Readonly<Record<BookingType, FieldList>> = {
  flight: {
    airline: 'text',
    flight_number: 'text',
    departure_terminal: 'text',
    arrival_terminal: 'text',
    departure_time: 'time',
    arrival_time: 'time',
  },
  hotel: {
    property_name: 'text',
    check_in_time: 'time',
    check_out_time: 'time',
    address: 'text',
  },
  activity: { venue: 'text', time_slot: 'text' },
  restaurant: { restaurant_name: 'text', reservation_time: 'time' },
  generic: {},
}

// The switch for booking codes adds these.
const CODE_FIELDS: FieldList = { confirmation_code: 'text', notes: 'text' }

const CODE_DETAIL_FIELDS: Readonly<Record<BookingType, FieldList>> = {
  flight: { seat: 'text' },
  hotel: {},
  activity: { special_instructions: 'text' },
  restaurant: {},
  generic: {},
}

// The switch for notes adds this. The body of a trip and of a day is a note too.
const STOP_NOTE_FIELDS: FieldList = { notes: 'text' }

// The switch for costs adds these.
const COST_FIELDS: FieldList = { amount: 'number', currency: 'text' }

const BOOKING_COST_FIELDS: FieldList = {
  cost_amount: 'number',
  cost_currency: 'text',
}

const BUDGET_FIELDS: FieldList = {
  home_currency: 'text',
  total_amount: 'number',
}

const BUDGET_CATEGORY_FIELDS: FieldList = {
  category: 'word',
  allocated_amount: 'number',
}

/** A trip file needs times for a pin. The real ones tell when the planner worked. */
const NO_TIME = '1970-01-01T00:00:00.000Z'

const DATE_OR_TIME =
  /^(?:\d{4}-\d{2}-\d{2})?[T ]?(?:\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?(?:Z|[+-]\d{2}:?\d{2})?$/

/** Returns undefined when the field holds another kind of value. */
function shareValue(value: unknown, kind: Kind, codes: CodeFilter): unknown {
  if (kind === 'number' || kind === 'boolean') {
    return typeof value === kind ? value : undefined
  }
  if (typeof value !== 'string') return undefined
  if (kind === 'word') return value
  if (kind === 'id') return codes.id(value)
  return kind === 'time' && DATE_OR_TIME.test(value) ? value : codes.text(value)
}

/** Copies the listed fields. A field that holds another kind of value stays out. */
function pick<T = Readonly<Record<string, unknown>>>(
  source: unknown,
  fields: FieldList,
  codes: CodeFilter,
): T {
  const values = (source ?? {}) as Readonly<Record<string, unknown>>
  return Object.fromEntries(
    Object.entries(fields)
      .map(([name, kind]) => [name, shareValue(values[name], kind, codes)])
      .filter(([, value]) => value !== undefined),
  ) as T
}

const texts = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : []

interface Rules {
  readonly switches: ShareSwitches
  readonly codes: CodeFilter
}

function createFilter(source: FullTrip, switches: ShareSwitches): CodeFilter {
  if (switches.bookingCodes) {
    return { text: (value) => value, id: (value) => value }
  }
  const bookings = source.bookings ?? []
  const text = createCodeFilter(bookings)
  const ids = [
    source.trip.slug,
    ...[source.items, bookings, source.pins ?? []].flatMap(
      (rows: readonly { readonly id: string }[]) => rows.map(({ id }) => id),
    ),
  ]
  const taken = new Set(ids)
  const hidden = [...new Set(ids.filter((id) => text(id) !== id))]
  // Each id of the trip can block one name at most, so this list is long enough.
  const free = Array.from(
    { length: hidden.length + taken.size },
    (_, index) => `code-not-shared-${index + 1}`,
  ).filter((name) => !taken.has(name))
  const names = new Map(hidden.map((id, index) => [id, free[index]]))
  return { text, id: (value) => names.get(value) ?? value }
}

const byOrder = (
  a: { readonly sort_order: number },
  b: { readonly sort_order: number },
): number => a.sort_order - b.sort_order

function shareStop(item: PersistedItem, { switches, codes }: Rules): Item {
  return {
    ...pick<Pick<Item, 'id' | 'type' | 'name'>>(item, STOP_FIELDS, codes),
    ...(item.location
      ? { location: pick<Location>(item.location, PLACE_FIELDS, codes) }
      : {}),
    ...(switches.notes ? pick(item, STOP_NOTE_FIELDS, codes) : {}),
    ...(switches.costs && item.cost
      ? { cost: pick<Cost>(item.cost, COST_FIELDS, codes) }
      : {}),
  }
}

function shareDay(
  day: PersistedDay,
  { trip, items }: FullTrip,
  rules: Rules,
): Day {
  const { switches, codes } = rules
  const cities = texts(day.cities).map(codes.text)
  return {
    type: 'day',
    format_version: FORMAT_VERSION,
    trip: codes.id(trip.slug),
    ...pick<Pick<Day, 'date' | 'day_number'>>(day, DAY_FIELDS, codes),
    ...(cities.length > 0 ? { cities } : {}),
    items: items
      .filter((item) => item.day_id === day.id)
      .sort(byOrder)
      .map((item) => shareStop(item, rules)),
    body: switches.notes ? codes.text(day.body) : '',
  }
}

function sharePin(
  pin: PersistedPin,
  slug: string,
  dates: ReadonlyMap<string, string>,
  { codes }: Rules,
): MapPin {
  const date = pin.day_id === null ? undefined : dates.get(pin.day_id)
  return {
    sort_order: null,
    ...pick<Pick<MapPin, 'id' | 'source'>>(pin, PIN_FIELDS, codes),
    trip_id: slug,
    // A trip file has no id for a day. An import finds the day by this date.
    day_id: date === undefined ? null : `${slug}/${date}`,
    location: pick<MapPin['location']>(pin.location, PLACE_FIELDS, codes),
    poi_data: null,
    created_at: NO_TIME,
    updated_at: NO_TIME,
  }
}

function shareDetails(
  { type, details }: PersistedBooking,
  { switches: { bookingCodes }, codes }: Rules,
): BookingDetails {
  const shared = {
    ...pick(details, DETAIL_FIELDS[type], codes),
    ...(bookingCodes ? pick(details, CODE_DETAIL_FIELDS[type], codes) : {}),
  }
  if (type !== 'generic') return shared as unknown as BookingDetails

  const fields = (details as { readonly custom_fields?: unknown }).custom_fields
  const custom_fields = Object.fromEntries(
    Object.entries(bookingCodes ? (fields ?? {}) : {}).filter(
      ([, value]) => typeof value === 'string',
    ),
  )
  return { custom_fields } as BookingDetails
}

function shareBooking(
  booking: PersistedBooking,
  { booking_attachments: files = [] }: FullTrip,
  links: readonly PersistedBookingItemLink[],
  rules: Rules,
  choice?: PersistedBookingBudgetOverride,
): Booking {
  const { switches, codes } = rules
  const item_ids = links
    .filter((link) => link.booking_id === booking.id)
    .map((link) => codes.id(link.item_id))
  // The viewer then knows that a code exists and whom to ask.
  const hidesCode =
    !switches.bookingCodes && Boolean(booking.confirmation_code?.trim())
  // No name, number or content of a file leaves the phone.
  const hasTicket = files.some((file) => file.booking_id === booking.id)
  return {
    ...pick<Pick<Booking, 'id' | 'type' | 'name'>>(
      booking,
      BOOKING_FIELDS,
      codes,
    ),
    ...(switches.bookingCodes ? pick(booking, CODE_FIELDS, codes) : {}),
    ...(hidesCode ? { has_code: true } : {}),
    ...(hasTicket ? { has_ticket: true } : {}),
    ...(switches.costs ? pick(booking, BOOKING_COST_FIELDS, codes) : {}),
    ...(switches.costs && choice
      ? { budget: reverseMapBookingBudget(choice) }
      : {}),
    details: shareDetails(booking, rules),
    ...(item_ids.length > 0 ? { item_ids } : {}),
  }
}

function shareBudget(
  trip: FullTrip,
  { codes }: Rules,
): TrkipBudgetPlan | undefined {
  if (!trip.budget_plan) return undefined
  return {
    ...pick<Omit<TrkipBudgetPlan, 'categories'>>(
      trip.budget_plan,
      BUDGET_FIELDS,
      codes,
    ),
    categories: (trip.budget_categories ?? []).map((category) =>
      pick<TrkipBudgetCategoryAllocation>(
        category,
        BUDGET_CATEGORY_FIELDS,
        codes,
      ),
    ),
  }
}

/** Builds the trip that the group gets. It holds the listed fields and no others. */
export function buildSharedCopy(
  source: FullTrip,
  switches: ShareSwitches,
): TripFolder {
  const codes = createFilter(source, switches)
  const rules: Rules = { switches, codes }
  const slug = codes.id(source.trip.slug)
  const dates = new Map(source.days.map((day) => [day.id, day.date]))
  const pins = (source.pins ?? []).map((pin) =>
    sharePin(pin, slug, dates, rules),
  )
  // A link can stay behind after its stop is gone. Its id can then hold a code.
  const stops = new Set(
    source.items.filter((item) => dates.has(item.day_id)).map(({ id }) => id),
  )
  const links = (source.booking_links ?? []).filter((link) =>
    stops.has(link.item_id),
  )
  const budget = switches.costs ? shareBudget(source, rules) : undefined
  const choices = new Map(
    (source.booking_budget_overrides ?? []).map((choice) => [
      choice.booking_id,
      choice,
    ]),
  )

  const plannerName = codes.text(cleanName(switches.plannerName))

  const trip: Trip = {
    type: 'trip',
    format_version: FORMAT_VERSION,
    ...pick<Pick<Trip, 'name' | 'slug' | 'start_date' | 'end_date'>>(
      source.trip,
      TRIP_FIELDS,
      codes,
    ),
    home_currency: switches.costs ? source.trip.home_currency : NO_CURRENCY,
    ...(plannerName ? { [NAME_FIELD]: plannerName } : {}),
    destinations: [...source.destinations]
      .sort(byOrder)
      .map((destination) =>
        pick<Destination>(destination, DESTINATION_FIELDS, codes),
      ),
    bookings: (source.bookings ?? []).map((booking) =>
      shareBooking(booking, source, links, rules, choices.get(booking.id)),
    ),
    ...(pins.length > 0
      ? { map: { pins, tile_regions: [], poi_cache: {} } }
      : {}),
    ...(budget ? { budget } : {}),
    body: switches.notes ? codes.text(source.trip.body) : '',
  }

  const days = [...source.days]
    .sort((a, b) => a.day_number - b.day_number)
    .map((day) => shareDay(day, source, rules))

  return { trip, days }
}
