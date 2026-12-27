import type { Day, Item } from '@/lib/trkip-format'
import type { TripFolder } from '@/lib/trkip-format'
import type {
  FullTrip,
  PersistedDay,
  PersistedTrip,
} from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type {
  MergePlan,
  DayConflict,
  DayResolution,
} from '@/domains/trip-data/types/import-types'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { mapTrip } from '@/domains/trip-data/mappers/trip-mapper'
import { mapDestination } from '@/domains/trip-data/mappers/dest-mapper'
import { mapDay } from '@/domains/trip-data/mappers/day-mapper'
import { mapItem } from '@/domains/trip-data/mappers/item-mapper'
import { extractTags } from '@/domains/trip-data/mappers/type-mapper'
import {
  mapBooking,
  mapBookingLinks,
  mapBookingAttachments,
} from '@/domains/trip-data/mappers/booking-mapper'
import {
  tripToRow,
  destToRow,
  dayToRow,
  itemToRow,
} from '@/domains/trip-data/mappers/row-fns'
import {
  bookingToRow,
  bookingItemLinkToRow,
  bookingAttachmentToRow,
} from '@/domains/booking/mappers/row-fns'

// ---------------------------------------------------------------------------
// Normalised item shapes — only semantic content fields, no metadata
// ---------------------------------------------------------------------------

interface NormalisedItem {
  id: string
  type: string
  name: string
  time_start: string | null
  time_end: string | null
  duration: number | null
  category: string | null
  booked: boolean | null
  location: string | null
  cost: string | null
}

function normalizeIncomingItem(item: Item): NormalisedItem {
  return {
    id: item.id,
    type: item.type,
    name: item.name,
    time_start: item.time_start ?? null,
    time_end: item.time_end ?? null,
    duration: item.duration ?? null,
    category: item.category ?? null,
    booked: item.booked ?? null,
    location: item.location ? JSON.stringify(item.location) : null,
    cost: item.cost ? JSON.stringify(item.cost) : null,
  }
}

function normalizeExistingItem(item: PersistedItem): NormalisedItem {
  return {
    id: item.id,
    type: item.type,
    name: item.name,
    time_start: item.time_start ?? null,
    time_end: item.time_end ?? null,
    duration: item.duration ?? null,
    category: item.category ?? null,
    booked: item.booked ?? null,
    location: item.location ? JSON.stringify(item.location) : null,
    cost: item.cost ? JSON.stringify(item.cost) : null,
  }
}

// ---------------------------------------------------------------------------
// Private helper
// ---------------------------------------------------------------------------

function areDaysEqual(
  incoming: Day,
  existingDay: PersistedDay,
  existingItems: readonly PersistedItem[],
): boolean {
  // Compare known semantic fields on the day level — ignore extra fields and metadata
  if (incoming.day_number !== existingDay.day_number) return false
  if ((incoming.title ?? null) !== (existingDay.title ?? null)) return false
  if (incoming.body !== existingDay.body) return false

  // cities: compare as sorted JSON strings to be order-independent
  const incomingCities = JSON.stringify([...(incoming.cities ?? [])].sort())
  const existingCities = JSON.stringify([...(existingDay.cities ?? [])].sort())
  if (incomingCities !== existingCities) return false

  // Compare items by sorting both by id and comparing normalised shapes
  if (incoming.items.length !== existingItems.length) return false

  const normalisedIncoming = [...incoming.items]
    .map(normalizeIncomingItem)
    .sort((a, b) => a.id.localeCompare(b.id))

  const normalisedExisting = [...existingItems]
    .map(normalizeExistingItem)
    .sort((a, b) => a.id.localeCompare(b.id))

  return (
    JSON.stringify(normalisedIncoming) === JSON.stringify(normalisedExisting)
  )
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Computes a merge plan comparing incoming days against existing days by date.
 * Days present in existing but absent from incoming are preserved unchanged —
 * they do not appear in any plan bucket and are never touched by applyMergePlan.
 */
export function computeMergePlan(
  incoming: TripFolder,
  existing: FullTrip,
): MergePlan {
  // Build a lookup from existing data keyed by date
  const existingByDate = new Map<
    string,
    { day: PersistedDay; items: PersistedItem[] }
  >()
  for (const entry of daysWithItems(existing)) {
    existingByDate.set(entry.day.date, entry)
  }

  const newDays: Day[] = []
  const conflictingDays: DayConflict[] = []
  const unchangedDays: string[] = []

  for (const incomingDay of incoming.days) {
    const existingEntry = existingByDate.get(incomingDay.date)

    if (!existingEntry) {
      newDays.push(incomingDay)
      continue
    }

    if (areDaysEqual(incomingDay, existingEntry.day, existingEntry.items)) {
      unchangedDays.push(incomingDay.date)
    } else {
      conflictingDays.push({
        date: incomingDay.date,
        existingDay: existingEntry.day,
        incomingDay,
        existingItems: existingEntry.items,
        incomingItems: [...incomingDay.items],
      })
    }
  }

  return {
    tripSlug: existing.trip.slug,
    incoming,
    existing,
    newDays,
    conflictingDays,
    unchangedDays,
  }
}

export function daysWithItems(trip: FullTrip) {
  const byDay = new Map<string, PersistedItem[]>()
  for (const item of trip.items) {
    const items = byDay.get(item.day_id) ?? []
    items.push(item)
    byDay.set(item.day_id, items)
  }
  return trip.days.map((day) => ({ day, items: byDay.get(day.id) ?? [] }))
}

// ---------------------------------------------------------------------------
// applyMergePlan
// ---------------------------------------------------------------------------

export async function applyMergePlan(
  plan: MergePlan,
  resolutions: Map<string, DayResolution>,
  db: ISqliteAdapter,
): Promise<PersistedTrip> {
  const now = new Date().toISOString()
  const slug = plan.tripSlug
  const statements: Array<{ sql: string; params: unknown[] }> = []

  // 1. Trip metadata — incoming always wins
  const mappedTrip = mapTrip(plan.incoming.trip, now)
  // UPDATE the existing trip, preserving created_at from existing
  const tripRow = tripToRow({
    ...mappedTrip,
    created_at: plan.existing.trip.created_at,
  })
  const tripColumns = Object.keys(tripRow).filter((k) => k !== 'id')
  const setClause = tripColumns.map((c) => `${c} = ?`).join(', ')
  statements.push({
    sql: `UPDATE trips SET ${setClause} WHERE id = ?`,
    params: [...tripColumns.map((c) => tripRow[c]), slug],
  })

  // 2. Destinations — replace all (DELETE + INSERT)
  statements.push({
    sql: 'DELETE FROM destinations WHERE trip_id = ?',
    params: [slug],
  })
  for (let i = 0; i < plan.incoming.trip.destinations.length; i++) {
    const dest = mapDestination(plan.incoming.trip.destinations[i], slug, i)
    const row = destToRow(dest)
    const cols = Object.keys(row)
    statements.push({
      sql: `INSERT INTO destinations (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
      params: Object.values(row),
    })
  }

  // 3. Tags — replace all
  statements.push({
    sql: 'DELETE FROM trip_tags WHERE trip_id = ?',
    params: [slug],
  })
  const tags = extractTags(plan.incoming.trip)
  for (const tag of tags) {
    statements.push({
      sql: 'INSERT INTO trip_tags (trip_id, tag) VALUES (?, ?)',
      params: [slug, tag],
    })
  }

  // 3b. Bookings — replace all trip-level booking records
  statements.push({
    sql: 'DELETE FROM booking_attachments WHERE booking_id IN (SELECT id FROM bookings WHERE trip_id = ?)',
    params: [slug],
  })
  statements.push({
    sql: 'DELETE FROM booking_item_links WHERE booking_id IN (SELECT id FROM bookings WHERE trip_id = ?)',
    params: [slug],
  })
  statements.push({
    sql: 'DELETE FROM bookings WHERE trip_id = ?',
    params: [slug],
  })
  const bookingStatements: Array<{ sql: string; params: unknown[] }> = []
  const bookings = (plan.incoming.trip.bookings ?? []).map((booking) =>
    mapBooking(booking, slug, now),
  )
  const incomingBookings = plan.incoming.trip.bookings ?? []
  for (let i = 0; i < bookings.length; i++) {
    const booking = bookings[i]
    const source = incomingBookings[i]
    const bookingRow = bookingToRow(booking)
    const bookingCols = Object.keys(bookingRow)
    bookingStatements.push({
      sql: `INSERT INTO bookings (${bookingCols.join(', ')}) VALUES (${bookingCols.map(() => '?').join(', ')})`,
      params: Object.values(bookingRow),
    })
    for (const link of mapBookingLinks(booking.id, source.item_ids)) {
      const row = bookingItemLinkToRow(link)
      const cols = Object.keys(row)
      bookingStatements.push({
        sql: `INSERT INTO booking_item_links (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
        params: Object.values(row),
      })
    }
    for (const attachment of mapBookingAttachments(
      booking.id,
      source.attachments,
    )) {
      const row = bookingAttachmentToRow(attachment)
      const cols = Object.keys(row)
      bookingStatements.push({
        sql: `INSERT INTO booking_attachments (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
        params: Object.values(row),
      })
    }
  }

  // 4. New days — INSERT day + items
  for (const day of plan.newDays) {
    const mappedDay = mapDay(day, slug)
    const dayRow = dayToRow(mappedDay)
    const dayCols = Object.keys(dayRow)
    statements.push({
      sql: `INSERT INTO days (${dayCols.join(', ')}) VALUES (${dayCols.map(() => '?').join(', ')})`,
      params: Object.values(dayRow),
    })
    for (let i = 0; i < day.items.length; i++) {
      const mappedItem = mapItem(day.items[i], mappedDay.id, i)
      const itemRow = itemToRow(mappedItem)
      const itemCols = Object.keys(itemRow)
      statements.push({
        sql: `INSERT INTO items (${itemCols.join(', ')}) VALUES (${itemCols.map(() => '?').join(', ')})`,
        params: Object.values(itemRow),
      })
    }
  }

  // 5. Conflicting days — apply resolution
  for (const conflict of plan.conflictingDays) {
    const resolution = resolutions.get(conflict.date)
    if (!resolution || resolution === 'keep-existing') {
      // No-op — keep existing day and items as-is
      continue
    }

    if (resolution === 'take-incoming') {
      // Delete existing day's items, delete existing day, insert new day + items
      statements.push({
        sql: 'DELETE FROM items WHERE day_id = ?',
        params: [conflict.existingDay.id],
      })
      statements.push({
        sql: 'DELETE FROM days WHERE id = ?',
        params: [conflict.existingDay.id],
      })
      const mappedDay = mapDay(conflict.incomingDay, slug)
      const dayRow = dayToRow(mappedDay)
      const dayCols = Object.keys(dayRow)
      statements.push({
        sql: `INSERT INTO days (${dayCols.join(', ')}) VALUES (${dayCols.map(() => '?').join(', ')})`,
        params: Object.values(dayRow),
      })
      for (let i = 0; i < conflict.incomingDay.items.length; i++) {
        const mappedItem = mapItem(
          conflict.incomingDay.items[i],
          mappedDay.id,
          i,
        )
        const itemRow = itemToRow(mappedItem)
        const itemCols = Object.keys(itemRow)
        statements.push({
          sql: `INSERT INTO items (${itemCols.join(', ')}) VALUES (${itemCols.map(() => '?').join(', ')})`,
          params: Object.values(itemRow),
        })
      }
    } else {
      // Cherry-pick: resolution is { cherryPick: string[] } — item IDs to keep
      const keepIds = new Set(resolution.cherryPick)

      // Guard: reject empty cherry-pick — would silently delete all items
      if (keepIds.size === 0) {
        throw new Error(
          'Cherry-pick resolution must select at least one item ID. An empty selection would delete all items for this day.',
        )
      }

      // Guard: reject cherry-picks that select the same ID from both sides
      const existingKeptIds = conflict.existingItems
        .filter((i) => keepIds.has(i.id))
        .map((i) => i.id)
      const incomingKeptIds = conflict.incomingItems
        .filter((i) => keepIds.has(i.id))
        .map((i) => i.id)
      const overlap = existingKeptIds.filter((id) =>
        incomingKeptIds.includes(id),
      )
      if (overlap.length > 0) {
        throw new Error(
          `Cherry-pick conflict: item ID(s) ${overlap.join(', ')} exist in both existing and incoming items. Select each ID from only one side.`,
        )
      }

      // Guard: reject cherry-picks that reference IDs not found in either item list
      const allValidIds = new Set([
        ...conflict.existingItems.map((i) => i.id),
        ...conflict.incomingItems.map((i) => i.id),
      ])
      const unmatchedIds = [...keepIds].filter((id) => !allValidIds.has(id))
      if (unmatchedIds.length > 0) {
        throw new Error(
          `Cherry-pick resolution references unknown item ID(s): ${unmatchedIds.join(', ')}. All IDs must exist in either existing or incoming items.`,
        )
      }

      // Delete ALL existing items for this day
      statements.push({
        sql: 'DELETE FROM items WHERE day_id = ?',
        params: [conflict.existingDay.id],
      })

      // Re-insert existing items that are in the keep list
      let sortOrder = 0
      for (const item of conflict.existingItems) {
        if (keepIds.has(item.id)) {
          const itemRow = itemToRow({ ...item, sort_order: sortOrder++ })
          const itemCols = Object.keys(itemRow)
          statements.push({
            sql: `INSERT INTO items (${itemCols.join(', ')}) VALUES (${itemCols.map(() => '?').join(', ')})`,
            params: Object.values(itemRow),
          })
        }
      }

      // Insert incoming items that are in the keep list
      for (const item of conflict.incomingItems) {
        if (keepIds.has(item.id)) {
          const mappedItem = mapItem(item, conflict.existingDay.id, sortOrder++)
          const itemRow = itemToRow(mappedItem)
          const itemCols = Object.keys(itemRow)
          statements.push({
            sql: `INSERT INTO items (${itemCols.join(', ')}) VALUES (${itemCols.map(() => '?').join(', ')})`,
            params: Object.values(itemRow),
          })
        }
      }
    }
  }

  statements.push(...bookingStatements)

  // Execute all statements atomically
  await db.executeBatch(statements)

  return { ...mappedTrip, created_at: plan.existing.trip.created_at }
}
