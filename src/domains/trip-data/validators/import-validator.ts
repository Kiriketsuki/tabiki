import type { TripFolder, ValidationIssue } from '@/lib/trkip-format'
import type { ImportValidation } from '@/domains/trip-data/types/import-types'
import {
  readBudget,
  readMap,
  readTags,
} from '@/domains/trip-data/mappers/readable-blocks'
import { hasUnreadableBudget } from '@/domains/budget/mappers/booking-budget'
import { describeDuplicate, findDuplicateIds } from './duplicate-ids'

interface ImportTarget {
  /**
   * A new trip can hold two days with one date, because older versions made such
   * trips. A merge matches days by date, so it cannot take them.
   */
  readonly isNewTrip?: boolean
}

export function validateForImport(
  folder: TripFolder,
  { isNewTrip = false }: ImportTarget = {},
): ImportValidation {
  const errors: ValidationIssue[] = []
  const warnings: ValidationIssue[] = []

  // Check 1: Duplicate dates
  const seenDates = new Set<string>()
  const duplicateDates = new Set<string>()

  for (const day of folder.days) {
    if (seenDates.has(day.date)) {
      duplicateDates.add(day.date)
    } else {
      seenDates.add(day.date)
    }
  }

  for (const date of duplicateDates) {
    if (isNewTrip) {
      warnings.push({
        code: 'DOUBLE_DATE',
        severity: 'warning',
        field: 'days',
        message: `Two days have the date ${date}`,
      })
      continue
    }
    errors.push({
      code: 'DUPLICATE_ID',
      severity: 'error',
      field: 'days',
      message: `Duplicate date: ${date}`,
    })
  }

  // Check 2: Duplicate item IDs across days
  const itemIdToDayDate = new Map<string, string>()
  const duplicateItemIds = new Set<string>()

  for (const day of folder.days) {
    for (const item of day.items) {
      if (itemIdToDayDate.has(item.id)) {
        duplicateItemIds.add(item.id)
      } else {
        itemIdToDayDate.set(item.id, day.date)
      }
    }
  }

  for (const id of duplicateItemIds) {
    errors.push({
      code: 'DUPLICATE_ID',
      severity: 'error',
      field: 'items',
      message: `Duplicate item ID across days: ${id}`,
    })
  }

  // Check 2b: The same ID twice in the bookings, the budget or the map
  for (const duplicate of findDuplicateIds(folder.trip)) {
    errors.push({
      code: 'DUPLICATE_ID',
      severity: 'error',
      field: duplicate.field,
      message: describeDuplicate(duplicate),
    })
  }

  // Check 3: Slug mismatch
  const tripSlug = folder.trip.slug

  // ORPHAN_DAY is an error here: import enforcement gate that blocks importing days whose
  // slug doesn't match the trip. The folder-rules validator uses ORPHAN_DAY as a warning
  // for structural linting where the mismatch is flagged but doesn't block validation.
  for (const day of folder.days) {
    if (day.trip !== tripSlug) {
      errors.push({
        code: 'ORPHAN_DAY',
        severity: 'error',
        field: day.date,
        message: `Day references trip "${day.trip}" but folder trip slug is "${tripSlug}"`,
      })
    }
  }

  // Check 4: Dates outside trip range (warning only)
  const { start_date, end_date } = folder.trip

  for (const day of folder.days) {
    if (day.date < start_date || day.date > end_date) {
      warnings.push({
        code: 'DATE_OUT_OF_RANGE',
        severity: 'warning',
        field: day.date,
        message: `Day date ${day.date} is outside trip range ${start_date} to ${end_date}`,
      })
    }
  }

  // Check 5: Bookings that name a stop that is not in the file (warning only)
  for (const booking of folder.trip.bookings ?? []) {
    const unknown = (booking.item_ids ?? []).filter(
      (id) => !itemIdToDayDate.has(id),
    )
    if (unknown.length > 0) {
      warnings.push({
        code: 'UNKNOWN_ITEM',
        severity: 'warning',
        field: 'bookings',
        message: `Booking "${booking.name}" belongs to a stop that is not in the file: ${unknown.join(', ')}`,
      })
    }
  }

  // Check 6: Entries of the budget and the map that the import leaves out
  const skippedEntries = [
    {
      field: 'budget',
      skipped:
        readBudget(folder.trip.budget).skipped +
        (folder.trip.bookings ?? []).filter(hasUnreadableBudget).length,
    },
    { field: 'map', skipped: readMap(folder.trip.map).skipped },
    {
      field: 'tags',
      skipped: readTags((folder.trip as Record<string, unknown>)['tags'])
        .skipped,
    },
  ]
  for (const { field, skipped } of skippedEntries) {
    if (skipped > 0) {
      warnings.push({
        code: 'UNREADABLE_ENTRY',
        severity: 'warning',
        field,
        message: `The import leaves out ${skipped} unreadable entries of "${field}"`,
      })
    }
  }

  return { errors, warnings }
}
