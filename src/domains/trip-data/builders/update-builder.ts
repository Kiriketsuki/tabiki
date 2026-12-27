/**
 * Builds the statements that bring an incoming file into a trip that exists.
 * The merge and the import with replace both use it.
 *
 * What the file holds wins. What the file does not mention stays. A row that
 * stays keeps its ID and is updated in place. The rows that point to it, such as
 * booking links and routes, then stay with it. A delete and a new insert would
 * remove them, because the foreign keys of the database cascade.
 */

import type { Item, Trip } from '@/lib/trkip-format'
import type {
  FullTrip,
  PersistedDay,
  PersistedTrip,
} from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedPin } from '@/domains/map/models/persisted'
import type { SqlStatement } from './statement-builder'
import { mapTrip } from '@/domains/trip-data/mappers/trip-mapper'
import { mapDestination } from '@/domains/trip-data/mappers/dest-mapper'
import { mapItem } from '@/domains/trip-data/mappers/item-mapper'
import {
  mapBooking,
  mapBookingAttachments,
} from '@/domains/trip-data/mappers/booking-mapper'
import {
  readBudget,
  readPins,
} from '@/domains/trip-data/mappers/readable-blocks'
import { pinDate } from '@/domains/trip-data/mappers/pin-day'
import {
  dayToRow,
  destToRow,
  itemToRow,
  tripToRow,
} from '@/domains/trip-data/mappers/row-fns'
import {
  bookingAttachmentToRow,
  bookingToRow,
} from '@/domains/booking/mappers/row-fns'
import { pinToRow } from '@/domains/map/mappers/pin-row-fns'
import {
  budgetCategoryToRow,
  budgetPlanToRow,
  mapBudget,
} from '@/domains/budget/mappers/budget-mapper'
import { ExtraFieldsError } from '@/shared/db/errors'
import { MapExportService } from '@/domains/map/services/MapExportService'

type Row = Record<string, unknown>

/** What becomes of one day that the user chose to change. */
export interface DayChange {
  /** The day as it must be after the update. An existing day keeps its ID. */
  readonly day: PersistedDay
  /** "keep" changes the stops only. */
  readonly write: 'insert' | 'update' | 'keep'
  /** All stops of the day after the update. */
  readonly items: readonly PersistedItem[]
}

export interface TripUpdate {
  readonly existing: FullTrip
  readonly incoming: Trip
  readonly now: string
  readonly days: readonly DayChange[]
  readonly removedDayIds: readonly string[]
  /** Dates where the user kept the existing day. The file does not touch them. */
  readonly keptDates: ReadonlySet<string>
  /** Stops that the trip takes from the file, also the ones without a change. */
  readonly fileItemIds: ReadonlySet<string>
}

export interface TripUpdateResult {
  readonly trip: PersistedTrip
  readonly statements: readonly SqlStatement[]
}

const mapExportService = new MapExportService()

// ---- row statements ----------------------------------------------------

function insert(table: string, row: Row, verb = 'INSERT'): SqlStatement {
  const columns = Object.keys(row)
  return {
    sql: `${verb} INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
    params: Object.values(row),
  }
}

function update(table: string, row: Row): SqlStatement {
  const columns = Object.keys(row).filter((column) => column !== 'id')
  return {
    sql: `UPDATE ${table} SET ${columns.map((column) => `${column} = ?`).join(', ')} WHERE id = ?`,
    params: [...columns.map((column) => row[column]), row['id']],
  }
}

/**
 * Updates a row that this trip already has and inserts any other row. An ID that
 * belongs to another trip then fails the insert, and nothing changes.
 */
const save = (
  table: string,
  row: Row,
  ownIds: ReadonlySet<string>,
): SqlStatement =>
  ownIds.has(String(row['id'])) ? update(table, row) : insert(table, row)

const idsOf = (rows: readonly { id: string }[] = []): Set<string> =>
  new Set(rows.map((row) => row.id))

const without = (row: Row, column: string): Row =>
  Object.fromEntries(Object.entries(row).filter(([key]) => key !== column))

// ---- parts of the trip -------------------------------------------------

function fitsInRow(trip: PersistedTrip): boolean {
  try {
    tripToRow(trip)
    return true
  } catch (error) {
    if (error instanceof ExtraFieldsError) return false
    throw error
  }
}

function mergeTrip({ existing, incoming, now }: TripUpdate): PersistedTrip {
  const old = existing.trip
  const fromFile: PersistedTrip = {
    ...mapTrip(incoming, now),
    status: incoming.status ?? old.status,
    created_at: old.created_at,
  }
  // The column for unknown fields has a size limit. An old field that no longer
  // fits next to the fields of the file goes, so that the merge can finish.
  return Object.keys(old)
    .filter((key) => !(key in fromFile))
    .reduce<PersistedTrip>((trip, key) => {
      const next = { ...trip, [key]: old[key] }
      return fitsInRow(next) ? next : trip
    }, fromFile)
}

function destinationStatements(update: TripUpdate): SqlStatement[] {
  const { destinations, slug } = update.incoming
  if (destinations.length === 0) return []
  return [
    { sql: 'DELETE FROM destinations WHERE trip_id = ?', params: [slug] },
    ...destinations.map((destination, index) =>
      insert(
        'destinations',
        destToRow(mapDestination(destination, slug, index)),
      ),
    ),
  ]
}

function tagStatements({ incoming }: TripUpdate): SqlStatement[] {
  const tags = (incoming as Row)['tags']
  if (!Array.isArray(tags)) return []
  const names = new Set(tags.filter((tag) => typeof tag === 'string'))
  return [
    { sql: 'DELETE FROM trip_tags WHERE trip_id = ?', params: [incoming.slug] },
    ...[...names].map((tag) => ({
      sql: 'INSERT INTO trip_tags (trip_id, tag) VALUES (?, ?)',
      params: [incoming.slug, tag],
    })),
  ]
}

function dayStatements({
  existing,
  days,
  removedDayIds,
}: TripUpdate): SqlStatement[] {
  const updatedIds = days
    .filter((change) => change.write === 'update')
    .map((change) => change.day.id)
  const changedIds = new Set([
    ...days.map((change) => change.day.id),
    ...removedDayIds,
  ])
  const oldItemIds = idsOf(
    existing.items.filter((item) => changedIds.has(item.day_id)),
  )
  const newItemIds = idsOf(days.flatMap((change) => change.items))

  return [
    // A trip can hold each day number once. Two days can swap their numbers, so
    // the days that change give up their number first.
    ...[...updatedIds, ...removedDayIds].map((id) => ({
      sql: 'UPDATE days SET day_number = -day_number WHERE id = ?',
      params: [id],
    })),
    ...days
      .filter((change) => change.write !== 'keep')
      .map(({ day, write }) =>
        write === 'insert'
          ? insert('days', dayToRow(day))
          : update('days', dayToRow(day)),
      ),
    // Stops move before a day goes, because the delete of a day takes its stops.
    ...days
      .flatMap((change) => change.items)
      .map((item) => save('items', itemToRow(item), oldItemIds)),
    ...[...oldItemIds]
      .filter((id) => !newItemIds.has(id))
      .map((id) => ({ sql: 'DELETE FROM items WHERE id = ?', params: [id] })),
    ...removedDayIds.map((id) => ({
      sql: 'DELETE FROM days WHERE id = ?',
      params: [id],
    })),
  ]
}

/** Everything about the stops of a day that changes a route between them. */
const describeStops = (items: readonly PersistedItem[]): string =>
  JSON.stringify(
    [...items]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map(({ id, type, name, category, location }) => [
        id,
        type,
        name,
        category ?? null,
        location?.name ?? null,
        location?.address ?? null,
        location?.lat ?? null,
        location?.lng ?? null,
        location?.place_id ?? null,
      ]),
  )

/**
 * Asks for a new route where the stops changed. The route layer sees no change
 * by itself, because the stops and the days keep their IDs. A route can start
 * before the changed day and end after it, so the day numbers decide.
 */
function routeStatements({ existing, days }: TripUpdate): SqlStatement[] {
  return days
    .filter(({ day, items }) => {
      const old = existing.items.filter((item) => item.day_id === day.id)
      return describeStops(old) !== describeStops(items)
    })
    .map(({ day }) => ({
      sql: `UPDATE routes SET stale = 1
            WHERE trip_id = ? AND EXISTS (
              SELECT 1 FROM days AS first, days AS last
              WHERE first.id = routes.from_day_id AND last.id = routes.to_day_id
                AND ? BETWEEN first.day_number AND last.day_number
            )`,
      params: [day.trip_id, day.day_number],
    }))
}

function bookingStatements({
  existing,
  incoming,
  now,
  fileItemIds,
}: TripUpdate): SqlStatement[] {
  const oldBookings = new Map(
    (existing.bookings ?? []).map((booking) => [booking.id, booking]),
  )
  const oldFileIds = idsOf(existing.booking_attachments)

  return (incoming.bookings ?? []).flatMap((source) => {
    const old = oldBookings.get(source.id)
    const mapped = mapBooking(source, incoming.slug, now)
    const booking = old
      ? {
          ...mapped,
          status: source.status ?? old.status,
          created_at: old.created_at,
        }
      : mapped
    const itemIds = source.item_ids
    // The list of the file decides about the stops that come from the file. A
    // stop that the user kept also keeps its links.
    const droppedLinks = (existing.booking_links ?? []).filter(
      (link) =>
        link.booking_id === source.id &&
        itemIds !== undefined &&
        fileItemIds.has(link.item_id) &&
        !itemIds.includes(link.item_id),
    )
    const links = [
      ...droppedLinks.map((link) => ({
        sql: 'DELETE FROM booking_item_links WHERE booking_id = ? AND item_id = ?',
        params: [link.booking_id, link.item_id],
      })),
      // A link to a stop that the trip does not have would fail the update.
      ...(itemIds ?? []).map((itemId) => ({
        sql: `INSERT OR IGNORE INTO booking_item_links (booking_id, item_id)
              SELECT ?, id FROM items WHERE id = ?`,
        params: [source.id, itemId],
      })),
    ]
    return [
      save('bookings', bookingToRow(booking), new Set(oldBookings.keys())),
      ...links,
      ...mapBookingAttachments(source.id, source.attachments).map((file) =>
        save('booking_attachments', bookingAttachmentToRow(file), oldFileIds),
      ),
    ]
  })
}

function pinStatements({
  existing,
  incoming,
  days,
  removedDayIds,
  keptDates,
}: TripUpdate): SqlStatement[] {
  const oldPins = new Map((existing.pins ?? []).map((pin) => [pin.id, pin]))
  const oldDates = new Map(existing.days.map((day) => [day.id, day.date]))
  const idByDate = new Map([
    ...existing.days
      .filter((day) => !removedDayIds.includes(day.id))
      .map((day): [string, string] => [day.date, day.id]),
    ...days.map(({ day }): [string, string] => [day.date, day.id]),
  ])
  const liveIds = new Set(idByDate.values())
  const { pins: source } = readPins(incoming.map)
  const pins = mapExportService.mapBlockToPins(
    { pins: source, tile_regions: [], poi_cache: {} },
    incoming.slug,
  )

  return pins.flatMap((pin: PersistedPin) => {
    const old = oldPins.get(pin.id)
    const date =
      oldDates.get(pin.day_id ?? '') ?? pinDate(pin.day_id, incoming.slug)
    if (date && keptDates.has(date)) return []

    // A day ID without a match says nothing, so the pin keeps the day it has.
    const isUnknownDay = pin.day_id !== null && date === null
    const wanted = isUnknownDay ? old?.day_id : date && idByDate.get(date)
    const dayId = wanted && liveIds.has(wanted) ? wanted : null
    const row = pinToRow({ ...pin, day_id: dayId })
    // A pin with this ID can belong to another trip. That trip keeps it.
    return [old ? update('pins', row) : insert('pins', row, 'INSERT OR IGNORE')]
  })
}

function budgetStatements({
  existing,
  incoming,
  now,
}: TripUpdate): SqlStatement[] {
  const { budget: source } = readBudget(incoming.budget)
  if (!source) return []
  const { budget_plan: plan, budget_categories: categories } = mapBudget(
    source,
    incoming.slug,
    now,
  )
  const old = existing.budget_plan
  const planId = old?.id ?? plan.id
  return [
    old
      ? update(
          'budget_plans',
          without(budgetPlanToRow({ ...plan, id: planId }), 'created_at'),
        )
      : insert('budget_plans', budgetPlanToRow(plan)),
    ...categories.map((category) => {
      const { sql, params } = insert(
        'budget_categories',
        budgetCategoryToRow({ ...category, plan_id: planId }),
      )
      return {
        sql: `${sql} ON CONFLICT(plan_id, category) DO UPDATE
              SET allocated_amount = excluded.allocated_amount, currency = excluded.currency`,
        params,
      }
    }),
  ]
}

// ---- public API --------------------------------------------------------

/** Gives the stops of the file their day and their order. */
export const mapItems = (
  items: readonly Item[],
  dayId: string,
): PersistedItem[] => items.map((item, index) => mapItem(item, dayId, index))

export function buildTripUpdate(change: TripUpdate): TripUpdateResult {
  const trip = mergeTrip(change)
  return {
    trip,
    statements: [
      update('trips', tripToRow(trip)),
      ...destinationStatements(change),
      ...tagStatements(change),
      ...dayStatements(change),
      ...routeStatements(change),
      ...bookingStatements(change),
      ...pinStatements(change),
      ...budgetStatements(change),
    ],
  }
}
