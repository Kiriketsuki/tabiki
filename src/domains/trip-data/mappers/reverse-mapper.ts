import type { Trip, Destination } from '@/lib/trkip-format/types/trip'
import type { Day, Item, Cost } from '@/lib/trkip-format/types/day'
import type { Booking } from '@/lib/trkip-format/types/booking'
import type { TripFolder } from '@/lib/trkip-format/types/common'
import type {
  PersistedTrip,
  PersistedDestination,
  PersistedDay,
  FullTrip,
} from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type {
  PersistedBooking,
  PersistedBookingAttachment,
  PersistedBookingItemLink,
} from '@/domains/booking/models/persisted'
import type {
  PersistedBookingBudgetOverride,
  PersistedBudgetPlan,
  PersistedBudgetCategory,
} from '@/domains/budget/models/persisted'
import type { ExportOptions } from '@/domains/trip-data/types/export-types'
import { reverseMapBooking } from './booking-mapper'
import { reverseMapBudget } from '@/domains/budget/mappers/budget-mapper'

function reverseMapDestination(dest: PersistedDestination): Destination {
  const knownPersistedKeys = new Set(['id', 'trip_id', 'sort_order'])
  const extra: Record<string, unknown> = {}
  for (const key of Object.keys(dest)) {
    if (!knownPersistedKeys.has(key)) {
      extra[key] = (dest as Record<string, unknown>)[key]
    }
  }
  return {
    ...extra,
    name: dest.name,
    lat: dest.lat,
    lng: dest.lng,
    country: dest.country,
  }
}

export function reverseMapTrip(
  trip: PersistedTrip,
  destinations: readonly PersistedDestination[],
  tags: readonly string[],
  budgetPlan?: PersistedBudgetPlan,
  budgetCategories?: readonly PersistedBudgetCategory[],
): Trip {
  const knownPersistedKeys = new Set([
    'id',
    'slug',
    'format_version',
    'name',
    'start_date',
    'end_date',
    'home_currency',
    'status',
    'body',
    'created_at',
    'updated_at',
    'bookings',
    // Older versions saved a second copy of these. The tables are right.
    'tags',
    'budget',
  ])
  const extra: Record<string, unknown> = {}
  for (const key of Object.keys(trip)) {
    if (!knownPersistedKeys.has(key)) {
      extra[key] = (trip as Record<string, unknown>)[key]
    }
  }

  const sortedDestinations = [...destinations]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map(reverseMapDestination)

  const result: Trip = {
    ...extra,
    type: 'trip',
    format_version: trip.format_version,
    name: trip.name,
    slug: trip.slug,
    start_date: trip.start_date,
    end_date: trip.end_date,
    home_currency: trip.home_currency,
    destinations: sortedDestinations,
    status: trip.status,
    body: trip.body,
  }

  const withTags = tags.length > 0 ? { ...result, tags } : result
  if (budgetPlan && budgetCategories) {
    return {
      ...withTags,
      budget: reverseMapBudget(budgetPlan, budgetCategories),
    }
  }
  return withTags
}

export function reverseMapItem(item: PersistedItem): Item {
  const knownPersistedKeys = new Set([
    'id',
    'day_id',
    'type',
    'name',
    'time_start',
    'time_end',
    'duration',
    'location',
    'cost',
    'category',
    'booked',
    'sort_order',
  ])
  const extra: Record<string, unknown> = {}
  for (const key of Object.keys(item)) {
    if (!knownPersistedKeys.has(key)) {
      extra[key] = (item as Record<string, unknown>)[key]
    }
  }

  const cost: Cost | undefined = item.cost ? { ...item.cost } : undefined

  return {
    ...extra,
    id: item.id,
    type: item.type,
    name: item.name,
    time_start: item.time_start,
    time_end: item.time_end,
    duration: item.duration,
    location: item.location,
    cost,
    category: item.category,
    booked: item.booked,
  }
}

export function reverseMapDay(
  day: PersistedDay,
  items: readonly PersistedItem[],
): Day {
  const knownPersistedKeys = new Set([
    'id',
    'trip_id',
    'format_version',
    'date',
    'day_number',
    'title',
    'cities',
    'body',
  ])
  const extra: Record<string, unknown> = {}
  for (const key of Object.keys(day)) {
    if (!knownPersistedKeys.has(key)) {
      extra[key] = (day as Record<string, unknown>)[key]
    }
  }

  const sortedItems = [...items]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map(reverseMapItem)

  return {
    ...extra,
    type: 'day',
    format_version: day.format_version,
    trip: day.trip_id,
    date: day.date,
    day_number: day.day_number,
    title: day.title,
    cities: day.cities,
    body: day.body,
    items: sortedItems,
  }
}

function groupByBookingId<T extends { readonly booking_id: string }>(
  rows: readonly T[],
): ReadonlyMap<string, readonly T[]> {
  const map = new Map<string, T[]>()
  for (const row of rows) {
    const existing = map.get(row.booking_id)
    if (existing) {
      existing.push(row)
    } else {
      map.set(row.booking_id, [row])
    }
  }
  return map
}

export function reverseMapBookings(
  bookings: readonly PersistedBooking[],
  bookingLinks: readonly PersistedBookingItemLink[],
  bookingAttachments: readonly PersistedBookingAttachment[],
  budgetChoices: readonly PersistedBookingBudgetOverride[] = [],
): Booking[] {
  const choiceByBookingId = new Map(
    budgetChoices.map((choice) => [choice.booking_id, choice]),
  )
  const linksByBookingId = groupByBookingId(bookingLinks)
  const attachmentsByBookingId = groupByBookingId(bookingAttachments)

  return bookings.map((booking) =>
    reverseMapBooking(
      booking,
      linksByBookingId.get(booking.id) ?? [],
      attachmentsByBookingId.get(booking.id) ?? [],
      choiceByBookingId.get(booking.id),
    ),
  )
}

export function reverseMapFolder(
  fullTrip: FullTrip,
  options?: ExportOptions,
): TripFolder {
  const trip = reverseMapTrip(
    fullTrip.trip,
    fullTrip.destinations,
    fullTrip.tags,
    fullTrip.budget_plan,
    fullTrip.budget_categories,
  )

  const itemsByDay = new Map<string, PersistedItem[]>()
  for (const item of fullTrip.items) {
    const existing = itemsByDay.get(item.day_id) ?? []
    itemsByDay.set(item.day_id, [...existing, item])
  }

  let sortedDays = [...fullTrip.days].sort(
    (a, b) => a.day_number - b.day_number,
  )
  if (options?.days !== undefined) {
    const dayFilter = options.days
    sortedDays = sortedDays.filter((d) => dayFilter.includes(d.day_number))
  }

  const days = sortedDays.map((day) =>
    reverseMapDay(day, itemsByDay.get(day.id) ?? []),
  )

  const bookings = reverseMapBookings(
    fullTrip.bookings ?? [],
    fullTrip.booking_links ?? [],
    fullTrip.booking_attachments ?? [],
    fullTrip.booking_budget_overrides,
  )

  return { trip: { ...trip, bookings }, days }
}
