import { withoutNoPlace } from '@/shared/point'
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
  FileCopy,
} from '@/domains/trip-data/types/import-types'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { cleanAttachments } from '@/domains/booking/services/attachment-cleanup'
import { saveWithFiles, type AttachmentFiles } from './file-copies'
import { requireUnchanged } from './unchanged-trip'
import { mapDay } from '@/domains/trip-data/mappers/day-mapper'
import {
  buildTripUpdate,
  mapItems,
  type DayChange,
} from '@/domains/trip-data/builders/update-builder'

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
    location: item.location
      ? JSON.stringify(withoutNoPlace(item.location))
      : null,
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
    location: item.location
      ? JSON.stringify(withoutNoPlace(item.location))
      : null,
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
  // The number of a day follows from its date, so it is no difference.
  // Compare known semantic fields on the day level — ignore extra fields and metadata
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

/** The attached files of another trip that the merge needs a copy of. */
interface MergeFiles {
  readonly fileCopies?: readonly FileCopy[]
  readonly files?: AttachmentFiles
}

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
  { fileCopies, files }: MergeFiles = {},
): Promise<PersistedTrip> {
  const now = new Date().toISOString()
  const slug = plan.tripSlug

  // 1. New days
  const newDays = plan.newDays.map((source): DayChange => {
    const day = mapDay(source, slug)
    return { day, write: 'insert', items: mapItems(source.items, day.id) }
  })

  // 2. Conflicting days, as the user resolved them
  const keptDates = new Set(
    plan.conflictingDays
      .map((conflict) => conflict.date)
      .filter(
        (date) =>
          (resolutions.get(date) ?? 'keep-existing') === 'keep-existing',
      ),
  )
  const changedDays = plan.conflictingDays.flatMap((conflict): DayChange[] => {
    const resolution = resolutions.get(conflict.date)
    if (!resolution || resolution === 'keep-existing') return []

    const { existingDay, incomingDay } = conflict
    if (resolution === 'take-incoming') {
      return [
        {
          day: { ...mapDay(incomingDay, slug), id: existingDay.id },
          write: 'update',
          items: mapItems(conflict.incomingItems, existingDay.id),
        },
      ]
    }

    const { existingItems, incomingItems } = pickItems(
      conflict,
      resolution.cherryPick,
    )
    // A replacement keeps its place. Append new stops and copies in file order.
    const positions = new Map(
      plan.existing.items
        .filter((item) => item.day_id === existingDay.id)
        .map((item) => [item.id, item.sort_order]),
    )
    const items = [
      ...existingItems,
      ...mapItems(incomingItems, existingDay.id),
    ].sort(
      (a, b) =>
        (positions.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
        (positions.get(b.id) ?? Number.MAX_SAFE_INTEGER),
    )
    return [
      {
        day: existingDay,
        write: 'keep',
        items: items.map((item, sort_order) => ({ ...item, sort_order })),
      },
    ]
  })

  // 3. Stops that come from the file. The user did not choose the others.
  const cherryPicked = new Set(
    [...resolutions.values()].flatMap((resolution) =>
      typeof resolution === 'object' ? resolution.cherryPick : [],
    ),
  )
  const fileItemIds = new Set(
    plan.incoming.days
      .filter((day) => !keptDates.has(day.date))
      .flatMap((day) =>
        day.items
          .map((item) => item.id)
          .filter(
            (id) =>
              typeof resolutions.get(day.date) !== 'object' ||
              cherryPicked.has(id),
          ),
      ),
  )

  const { trip, statements } = buildTripUpdate({
    existing: plan.existing,
    incoming: plan.incoming.trip,
    now,
    days: [...newDays, ...changedDays],
    keptDates,
    fileItemIds,
  })

  // Execute all statements atomically
  await saveWithFiles(db, statements, {
    fileCopies,
    files,
    check: requireUnchanged(plan.existing),
  })
  await cleanAttachments(db)

  return trip
}

/** Splits a cherry-pick into the stops that stay and the stops that come in. */
function pickItems(
  conflict: DayConflict,
  cherryPick: readonly string[],
): { existingItems: PersistedItem[]; incomingItems: Item[] } {
  const keepIds = new Set(cherryPick)

  // Guard: reject empty cherry-pick, because it would delete all items
  if (keepIds.size === 0) {
    throw new Error(
      'Cherry-pick resolution must select at least one item ID. An empty selection would delete all items for this day.',
    )
  }

  const existingItems = conflict.existingItems.filter((i) => keepIds.has(i.id))
  const incomingItems = conflict.incomingItems.filter((i) => keepIds.has(i.id))

  // Guard: reject cherry-picks that select the same ID from both sides
  const incomingIds = new Set(incomingItems.map((i) => i.id))
  const overlap = existingItems
    .map((i) => i.id)
    .filter((i) => incomingIds.has(i))
  if (overlap.length > 0) {
    throw new Error(
      `Cherry-pick conflict: item ID(s) ${overlap.join(', ')} exist in both existing and incoming items. Select each ID from only one side.`,
    )
  }

  // Guard: reject cherry-picks that reference IDs not found in either item list
  const allValidIds = new Set(
    [...conflict.existingItems, ...conflict.incomingItems].map((i) => i.id),
  )
  const unmatchedIds = [...keepIds].filter((id) => !allValidIds.has(id))
  if (unmatchedIds.length > 0) {
    throw new Error(
      `Cherry-pick resolution references unknown item ID(s): ${unmatchedIds.join(', ')}. All IDs must exist in either existing or incoming items.`,
    )
  }

  return { existingItems, incomingItems }
}
