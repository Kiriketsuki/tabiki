/**
 * Builds the statements that bring an incoming file into a trip that exists.
 * The merge and the import with replace both use it.
 *
 * What the file holds wins. What the file does not mention stays. The person
 * chooses the days and stops, so a chosen stop becomes what the file says. The
 * merge page does not show the bookings, budget, pins and destinations. There, a
 * single field that the file does not hold stays too. A row that stays keeps its ID and is updated in place. The rows that point to it, such as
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
import type { MapPin, TripMapBlock } from '@/lib/trkip-format/types/common'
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
  readMap,
} from '@/domains/trip-data/mappers/readable-blocks'
import {
  mergeBody,
  mergeBooking,
  mergeDay,
  mergeFields,
  mergeItem,
} from '@/domains/trip-data/mappers/merge-fields'
import {
  describeDuplicate,
  findDuplicateIds,
} from '@/domains/trip-data/validators/duplicate-ids'
import { findBudgetConflict } from '@/domains/trip-data/validators/budget-currency'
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

/** Rows that belong to a trip. The one parameter is the ID of the trip. */
const OF_TRIP = {
  days: 'days.trip_id = ?',
  items: 'items.day_id IN (SELECT id FROM days WHERE trip_id = ?)',
  bookings: 'bookings.trip_id = ?',
  booking_attachments:
    'booking_attachments.booking_id IN (SELECT id FROM bookings WHERE trip_id = ?)',
  pins: 'pins.trip_id = ?',
} as const

type TripTable = keyof typeof OF_TRIP

/**
 * Updates a row that this trip had when the person opened the preview, and
 * inserts any other row. An ID that belongs to another trip fails the insert,
 * and nothing changes. A row can also move to another trip after the preview.
 * The check inside the statement then leaves that row alone.
 */
function save(
  table: TripTable,
  row: Row,
  tripId: string,
  ownIds: ReadonlySet<string>,
): SqlStatement {
  const { sql, params } = insert(table, row)
  if (!ownIds.has(String(row['id']))) return { sql, params }
  const changes = Object.keys(row)
    .filter((column) => column !== 'id')
    .map((column) => `${column} = excluded.${column}`)
  return {
    sql: `${sql} ON CONFLICT(id) DO UPDATE SET ${changes.join(', ')} WHERE ${OF_TRIP[table]}`,
    params: [...params, tripId],
  }
}

const remove = (
  table: TripTable,
  id: string,
  tripId: string,
): SqlStatement => ({
  sql: `DELETE FROM ${table} WHERE id = ? AND ${OF_TRIP[table]}`,
  params: [id, tripId],
})

function updateTrip(row: Row): SqlStatement {
  const columns = Object.keys(row).filter((column) => column !== 'id')
  return {
    sql: `UPDATE trips SET ${columns.map((column) => `${column} = ?`).join(', ')} WHERE id = ?`,
    params: [...columns.map((column) => row[column]), row['id']],
  }
}

const idsOf = (rows: readonly { id: string }[] = []): Set<string> =>
  new Set(rows.map((row) => row.id))

// ---- parts of the trip -------------------------------------------------

function mergeTrip({ existing, incoming, now }: TripUpdate): PersistedTrip {
  const saved = existing.trip
  const mapped = mapTrip(incoming, now)
  return {
    ...mergeFields(saved, mapped),
    status: incoming.status ?? saved.status,
    body: mergeBody(saved.body, mapped.body),
    created_at: saved.created_at,
    ...(incoming.map ? { map: mergeMap(saved['map'], incoming.map) } : {}),
  }
}

/** The pins have a table. This block keeps the map areas and the place cache. */
function mergeMap(saved: unknown, incoming: TripMapBlock): TripMapBlock {
  const { map: old } = readMap(saved)
  const { map } = readMap(incoming)
  return {
    pins: map.pins,
    tile_regions: Array.isArray(incoming.tile_regions)
      ? map.tile_regions
      : old.tile_regions,
    poi_cache: { ...old.poi_cache, ...map.poi_cache },
  }
}

function destinationStatements({
  existing,
  incoming,
}: TripUpdate): SqlStatement[] {
  // A destination has no ID in the file, so its name finds the saved one.
  const saved = new Map(existing.destinations.map((dest) => [dest.name, dest]))
  const names = new Set<string>()
  return [
    {
      sql: 'DELETE FROM destinations WHERE trip_id = ?',
      params: [incoming.slug],
    },
    ...incoming.destinations.map((source, index) => {
      const mapped = mapDestination(source, incoming.slug, index)
      const old = names.has(source.name) ? undefined : saved.get(source.name)
      names.add(source.name)
      const dest = old ? { ...mergeFields(old, mapped), id: old.id } : mapped
      return insert('destinations', destToRow(dest))
    }),
  ]
}

function tagStatements({ incoming }: TripUpdate): SqlStatement[] {
  const tags = (incoming as Row)['tags']
  if (tags !== null && !Array.isArray(tags)) return []
  const names = new Set(
    (tags ?? []).filter((tag: unknown) => typeof tag === 'string'),
  )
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
  const tripId = existing.trip.id
  const oldDayIds = idsOf(existing.days)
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
      sql: 'UPDATE days SET day_number = -day_number WHERE id = ? AND trip_id = ?',
      params: [id, tripId],
    })),
    ...days
      .filter((change) => change.write !== 'keep')
      .map(({ day }) => save('days', dayToRow(day), tripId, oldDayIds)),
    // Stops move before a day goes, because the delete of a day takes its stops.
    ...days
      .flatMap((change) => change.items)
      .map((item) => save('items', itemToRow(item), tripId, oldItemIds)),
    ...[...oldItemIds]
      .filter((id) => !newItemIds.has(id))
      .map((id) => remove('items', id, tripId)),
    ...removedDayIds.map((id) => remove('days', id, tripId)),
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

/** The stops that the trip has after the update. */
function itemIdsAfter({
  existing,
  days,
  removedDayIds,
}: TripUpdate): Set<string> {
  const changed = new Set([
    ...days.map((change) => change.day.id),
    ...removedDayIds,
  ])
  return new Set([
    ...idsOf(existing.items.filter((item) => !changed.has(item.day_id))),
    ...idsOf(days.flatMap((change) => change.items)),
  ])
}

function bookingStatements(change: TripUpdate): SqlStatement[] {
  const { existing, incoming, now, fileItemIds } = change
  const tripId = existing.trip.id
  const oldBookings = new Map(
    (existing.bookings ?? []).map((booking) => [booking.id, booking]),
  )
  const oldFiles = new Map(
    (existing.booking_attachments ?? []).map((file) => [file.id, file]),
  )
  const tripItemIds = itemIdsAfter(change)

  return (incoming.bookings ?? []).flatMap((source) => {
    const old = oldBookings.get(source.id)
    const booking = mergeBooking(
      old,
      mapBooking(source, incoming.slug, now),
      source,
    )
    // Only a stop of this trip can get a link. If the file names no such stop,
    // it says nothing about the links. validateForImport warns about it.
    const named = source.item_ids ?? []
    const itemIds = named.filter((id) => tripItemIds.has(id))
    const isListUsable = source.item_ids && (!named.length || itemIds.length)
    // The list of the file decides about the stops that come from the file. A
    // stop that the user kept also keeps its links.
    const droppedLinks = (existing.booking_links ?? []).filter(
      (link) =>
        isListUsable &&
        link.booking_id === source.id &&
        fileItemIds.has(link.item_id) &&
        !itemIds.includes(link.item_id),
    )
    return [
      save(
        'bookings',
        bookingToRow(booking),
        tripId,
        new Set(oldBookings.keys()),
      ),
      ...droppedLinks.map((link) => ({
        sql: `DELETE FROM booking_item_links WHERE booking_id = ? AND item_id = ?
              AND booking_id IN (SELECT id FROM bookings WHERE trip_id = ?)`,
        params: [link.booking_id, link.item_id, tripId],
      })),
      ...itemIds.map((itemId) => ({
        sql: `INSERT OR IGNORE INTO booking_item_links (booking_id, item_id)
              SELECT bookings.id, items.id FROM bookings
              JOIN days ON days.trip_id = bookings.trip_id
              JOIN items ON items.day_id = days.id
              WHERE bookings.id = ? AND items.id = ? AND bookings.trip_id = ?`,
        params: [source.id, itemId, tripId],
      })),
      ...(source.attachments ?? []).flatMap((file) =>
        mapBookingAttachments(source.id, [file]).map((mapped) => {
          const saved = oldFiles.get(file.id)
          const merged = mergeFields(saved, {
            ...mapped,
            created_at: file.created_at ?? saved?.created_at ?? now,
          })
          return save(
            'booking_attachments',
            bookingAttachmentToRow(merged),
            tripId,
            new Set(oldFiles.keys()),
          )
        }),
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
  const { map } = readMap(incoming.map)
  const sources = new Map(
    (incoming.map?.pins ?? []).map((pin) => [pin?.id, pin as Partial<MapPin>]),
  )

  return mapExportService.mapBlockToPins(map, incoming.slug).flatMap((pin) => {
    const old = oldPins.get(pin.id)
    const date =
      oldDates.get(pin.day_id ?? '') ?? pinDate(pin.day_id, incoming.slug)
    // The user kept this day, so the file does not touch its pins. The file can
    // also name another day, or none, for a pin that is on this day now.
    const oldDate = oldDates.get(old?.day_id ?? '')
    if ([date, oldDate].some((day) => day && keptDates.has(day))) return []

    // readMap fills in what a pin lacks, so the source tells what is absent. A
    // day without a match says nothing, so the pin keeps the day that it has.
    const source = sources.get(pin.id) ?? {}
    const dayId =
      source.day_id === null ? null : date ? idByDate.get(date) : old?.day_id
    const merged: PersistedPin = {
      ...pin,
      day_id: dayId && liveIds.has(dayId) ? dayId : null,
      sort_order:
        source.sort_order === undefined
          ? (old?.sort_order ?? null)
          : pin.sort_order,
      poi_data:
        source.poi_data === null
          ? null
          : (pin.poi_data ?? old?.poi_data ?? null),
      created_at: old?.created_at ?? pin.created_at,
      updated_at: source.updated_at ?? old?.updated_at ?? '',
    }
    const row = pinToRow(merged)
    // A pin with this ID can belong to another trip. That trip keeps it.
    return [
      old
        ? save('pins', row, incoming.slug, new Set(oldPins.keys()))
        : insert('pins', row, 'INSERT OR IGNORE'),
    ]
  })
}

function budgetStatements({
  existing,
  incoming,
  now,
}: TripUpdate): SqlStatement[] {
  const { budget: source } = readBudget(incoming.budget)
  if (!source || findBudgetConflict(existing, incoming)) return []
  const { budget_plan: plan, budget_categories: categories } = mapBudget(
    source,
    incoming.slug,
    now,
  )
  const old = existing.budget_plan
  const planId = old?.id ?? plan.id
  return [
    old
      ? {
          sql: `UPDATE budget_plans SET home_currency = ?, total_amount = ?, updated_at = ?
                WHERE id = ? AND trip_id = ?`,
          params: [
            plan.home_currency,
            plan.total_amount,
            now,
            old.id,
            old.trip_id,
          ],
        }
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

/** Keeps the saved fields of the days and stops that the file does not hold. */
function mergeDays({ existing, days }: TripUpdate): DayChange[] {
  const savedDays = new Map(existing.days.map((day) => [day.id, day]))
  const savedItems = new Map(existing.items.map((item) => [item.id, item]))
  return days.map((change) => ({
    ...change,
    day:
      change.write === 'update'
        ? mergeDay(savedDays.get(change.day.id), change.day)
        : change.day,
    items: change.items.map((item) => mergeItem(savedItems.get(item.id), item)),
  }))
}

export function buildTripUpdate(source: TripUpdate): TripUpdateResult {
  const [duplicate] = findDuplicateIds(source.incoming)
  if (duplicate) throw new Error(describeDuplicate(duplicate))

  const change = { ...source, days: mergeDays(source) }
  const trip = mergeTrip(change)
  return {
    trip,
    statements: [
      updateTrip(tripToRow(trip)),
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
