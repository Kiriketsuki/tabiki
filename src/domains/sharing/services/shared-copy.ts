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

/** What the planner chose to share on top of the plan, the places and the times. */
export interface ShareSwitches {
  readonly bookingCodes: boolean
  readonly costs: boolean
}

type Kind = 'string' | 'number' | 'boolean'
type FieldList = Readonly<Record<string, Kind>>

// The lists below are the only way into the shared copy. The server and each person
// with the link get these fields. A field that is on no list stays on the phone.
// Section 5 of the share link design explains the choice.

const TRIP_FIELDS: FieldList = {
  name: 'string',
  slug: 'string',
  start_date: 'string',
  end_date: 'string',
}

const DESTINATION_FIELDS: FieldList = {
  name: 'string',
  lat: 'number',
  lng: 'number',
  country: 'string',
  time_zone: 'string',
}

const DAY_FIELDS: FieldList = {
  date: 'string',
  day_number: 'number',
  title: 'string',
}

const STOP_FIELDS: FieldList = {
  id: 'string',
  type: 'string',
  name: 'string',
  time_start: 'string',
  time_end: 'string',
  duration: 'number',
  category: 'string',
  booked: 'boolean',
  skipped: 'boolean',
}

const PLACE_FIELDS: FieldList = {
  name: 'string',
  address: 'string',
  lat: 'number',
  lng: 'number',
}

const PIN_FIELDS: FieldList = {
  id: 'string',
  source: 'string',
  sort_order: 'number',
}

const BOOKING_FIELDS: FieldList = {
  id: 'string',
  type: 'string',
  status: 'string',
  name: 'string',
  provider: 'string',
  date_start: 'string',
  date_end: 'string',
}

const DETAIL_FIELDS: Readonly<Record<BookingType, FieldList>> = {
  flight: {
    airline: 'string',
    flight_number: 'string',
    departure_terminal: 'string',
    arrival_terminal: 'string',
    departure_time: 'string',
    arrival_time: 'string',
  },
  hotel: {
    property_name: 'string',
    check_in_time: 'string',
    check_out_time: 'string',
    address: 'string',
  },
  activity: { venue: 'string', time_slot: 'string' },
  restaurant: { restaurant_name: 'string', reservation_time: 'string' },
  generic: {},
}

// The switch for booking codes adds these.
const CODE_FIELDS: FieldList = { confirmation_code: 'string', notes: 'string' }

const CODE_DETAIL_FIELDS: Readonly<Record<BookingType, FieldList>> = {
  flight: { seat: 'string' },
  hotel: {},
  activity: { special_instructions: 'string' },
  restaurant: {},
  generic: {},
}

// The switch for costs adds these.
const COST_FIELDS: FieldList = { amount: 'number', currency: 'string' }

const BOOKING_COST_FIELDS: FieldList = {
  cost_amount: 'number',
  cost_currency: 'string',
}

const BUDGET_FIELDS: FieldList = {
  home_currency: 'string',
  total_amount: 'number',
}

const BUDGET_CATEGORY_FIELDS: FieldList = {
  category: 'string',
  allocated_amount: 'number',
}

/** A trip file needs a currency. This is the ISO 4217 code for "no currency". */
const NO_CURRENCY = 'XXX'

/** A trip file needs times for a pin. The real ones tell when the planner worked. */
const NO_TIME = '1970-01-01T00:00:00.000Z'

/** Copies the listed fields. A field that holds another kind of value stays out. */
function pick<T = Readonly<Record<string, unknown>>>(
  source: unknown,
  fields: FieldList,
): T {
  const values = (source ?? {}) as Readonly<Record<string, unknown>>
  return Object.fromEntries(
    Object.entries(fields)
      .filter(([name, kind]) => typeof values[name] === kind)
      .map(([name]) => [name, values[name]]),
  ) as T
}

const texts = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : []

const byOrder = (
  a: { readonly sort_order: number },
  b: { readonly sort_order: number },
): number => a.sort_order - b.sort_order

function shareStop(item: PersistedItem, switches: ShareSwitches): Item {
  return {
    ...pick<Pick<Item, 'id' | 'type' | 'name'>>(item, STOP_FIELDS),
    ...(item.location
      ? { location: pick<Location>(item.location, PLACE_FIELDS) }
      : {}),
    ...(switches.costs && item.cost
      ? { cost: pick<Cost>(item.cost, COST_FIELDS) }
      : {}),
  }
}

function shareDay(
  day: PersistedDay,
  { trip, items }: FullTrip,
  switches: ShareSwitches,
): Day {
  const cities = texts(day.cities)
  return {
    type: 'day',
    format_version: FORMAT_VERSION,
    trip: trip.slug,
    ...pick<Pick<Day, 'date' | 'day_number'>>(day, DAY_FIELDS),
    ...(cities.length > 0 ? { cities } : {}),
    items: items
      .filter((item) => item.day_id === day.id)
      .sort(byOrder)
      .map((item) => shareStop(item, switches)),
    body: day.body,
  }
}

function sharePin(
  pin: PersistedPin,
  slug: string,
  dates: ReadonlyMap<string, string>,
): MapPin {
  const date = pin.day_id === null ? undefined : dates.get(pin.day_id)
  return {
    sort_order: null,
    ...pick<Pick<MapPin, 'id' | 'source'>>(pin, PIN_FIELDS),
    trip_id: slug,
    // A trip file has no id for a day. An import finds the day by this date.
    day_id: date === undefined ? null : `${slug}/${date}`,
    location: pick<MapPin['location']>(pin.location, PLACE_FIELDS),
    poi_data: null,
    created_at: NO_TIME,
    updated_at: NO_TIME,
  }
}

function shareDetails(
  { type, details }: PersistedBooking,
  { bookingCodes }: ShareSwitches,
): BookingDetails {
  const shared = {
    ...pick(details, DETAIL_FIELDS[type]),
    ...(bookingCodes ? pick(details, CODE_DETAIL_FIELDS[type]) : {}),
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
  links: readonly PersistedBookingItemLink[],
  switches: ShareSwitches,
): Booking {
  const item_ids = links
    .filter((link) => link.booking_id === booking.id)
    .map((link) => link.item_id)
  // The viewer then knows that a code exists and whom to ask.
  const hidesCode =
    !switches.bookingCodes && Boolean(booking.confirmation_code?.trim())
  return {
    ...pick<Pick<Booking, 'id' | 'type' | 'name'>>(booking, BOOKING_FIELDS),
    ...(switches.bookingCodes ? pick(booking, CODE_FIELDS) : {}),
    ...(hidesCode ? { has_code: true } : {}),
    ...(switches.costs ? pick(booking, BOOKING_COST_FIELDS) : {}),
    details: shareDetails(booking, switches),
    ...(item_ids.length > 0 ? { item_ids } : {}),
  }
}

function shareBudget(trip: FullTrip): TrkipBudgetPlan | undefined {
  if (!trip.budget_plan) return undefined
  return {
    ...pick<Omit<TrkipBudgetPlan, 'categories'>>(
      trip.budget_plan,
      BUDGET_FIELDS,
    ),
    categories: (trip.budget_categories ?? []).map((category) =>
      pick<TrkipBudgetCategoryAllocation>(category, BUDGET_CATEGORY_FIELDS),
    ),
  }
}

/** Builds the trip that the group gets. It holds the listed fields and no others. */
export function buildSharedCopy(
  source: FullTrip,
  switches: ShareSwitches,
): TripFolder {
  const { slug } = source.trip
  const dates = new Map(source.days.map((day) => [day.id, day.date]))
  const pins = (source.pins ?? []).map((pin) => sharePin(pin, slug, dates))
  const budget = switches.costs ? shareBudget(source) : undefined

  const trip: Trip = {
    type: 'trip',
    format_version: FORMAT_VERSION,
    ...pick<Pick<Trip, 'name' | 'slug' | 'start_date' | 'end_date'>>(
      source.trip,
      TRIP_FIELDS,
    ),
    home_currency: switches.costs ? source.trip.home_currency : NO_CURRENCY,
    destinations: [...source.destinations]
      .sort(byOrder)
      .map((destination) => pick<Destination>(destination, DESTINATION_FIELDS)),
    bookings: (source.bookings ?? []).map((booking) =>
      shareBooking(booking, source.booking_links ?? [], switches),
    ),
    ...(pins.length > 0
      ? { map: { pins, tile_regions: [], poi_cache: {} } }
      : {}),
    ...(budget ? { budget } : {}),
    body: source.trip.body,
  }

  const days = [...source.days]
    .sort((a, b) => a.day_number - b.day_number)
    .map((day) => shareDay(day, source, switches))

  return { trip, days }
}
