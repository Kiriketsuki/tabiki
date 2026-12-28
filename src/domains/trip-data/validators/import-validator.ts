import type { TripFolder, ValidationIssue } from '@/lib/trkip-format'
import type { ImportValidation } from '@/domains/trip-data/types/import-types'
import {
  readBudget,
  readMap,
  readTags,
} from '@/domains/trip-data/mappers/readable-blocks'
import { hasUnreadableBudget } from '@/domains/budget/mappers/booking-budget'
import { noteLines } from '@/shared/note-lines'
import { describeDuplicate, findDuplicateIds } from './duplicate-ids'
import {
  MAX_TRIP_DAYS,
  TRIP_TOO_LONG,
  tripDays,
} from '@/domains/itinerary/utils/trip-length'

interface ImportTarget {
  /**
   * A new trip can hold two days with one date, because older versions made such
   * trips. A merge matches days by date, so it cannot take them.
   */
  readonly isNewTrip?: boolean
  /** A viewer only reads saved days. No calendar gaps need new rows. */
  readonly readOnly?: boolean
}

const sameDate = (date: string): string => `Two days have the date ${date}.`

export function validateForImport(
  folder: TripFolder,
  { isNewTrip = false, readOnly = false }: ImportTarget = {},
): ImportValidation {
  const errors: ValidationIssue[] = []
  const warnings: ValidationIssue[] = []
  const { start_date, end_date } = folder.trip
  if (!readOnly && tripDays(start_date, end_date) > MAX_TRIP_DAYS) {
    errors.push({
      code: 'TRIP_TOO_LONG',
      severity: 'error',
      field: 'end_date',
      message: TRIP_TOO_LONG,
    })
    return { errors, warnings }
  }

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
        message: sameDate(date),
      })
      continue
    }
    errors.push({
      code: 'DUPLICATE_ID',
      severity: 'error',
      field: 'days',
      message: sameDate(date),
    })
  }

  // Check 2: Duplicate item IDs across days
  const stopsById = new Map<string, readonly string[]>()

  for (const day of folder.days) {
    for (const item of day.items) {
      const stop = `${item.name} (${day.date})`
      stopsById.set(item.id, [...(stopsById.get(item.id) ?? []), stop])
    }
  }

  for (const stops of stopsById.values()) {
    if (stops.length < 2) continue
    errors.push({
      code: 'DUPLICATE_ID',
      severity: 'error',
      field: 'items',
      message: `${stops.length === 2 ? 'Two' : stops.length} stops have the same id: ${stops.join(', ')}.`,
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
        message: `The day ${day.date} belongs to another trip.`,
      })
    }
  }

  // Check 4: Dates outside trip range (warning only)
  for (const day of folder.days) {
    if (day.date < start_date || day.date > end_date) {
      warnings.push({
        code: 'DATE_OUT_OF_RANGE',
        severity: 'warning',
        field: day.date,
        message: `The day ${day.date} is before or after the trip.`,
      })
    }
  }

  // Check 5: Booking notes and stops that the import will skip
  for (const booking of folder.trip.bookings ?? []) {
    const { skipped } = noteLines(booking.notes)
    if (skipped.length > 0) {
      const lines = skipped.length === 1 ? 'line' : 'lines'
      const numbers = new Intl.ListFormat('en-GB').format(skipped.map(String))
      warnings.push({
        code: 'UNREADABLE_ENTRY',
        severity: 'warning',
        field: 'bookings',
        message: `Tabiki will skip ${lines} ${numbers} in the notes for "${booking.name}".`,
      })
    }
    const unknown = (booking.item_ids ?? []).filter((id) => !stopsById.has(id))
    if (unknown.length > 0) {
      warnings.push({
        code: 'UNKNOWN_ITEM',
        severity: 'warning',
        field: 'bookings',
        message: `The booking "${booking.name}" belongs to a stop that is not in the file.`,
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
        message: `Tabiki left out ${skipped} ${skipped === 1 ? 'entry' : 'entries'} of the ${field} that it cannot read.`,
      })
    }
  }

  return { errors, warnings }
}
