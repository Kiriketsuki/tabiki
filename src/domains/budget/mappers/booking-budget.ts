import type { Booking, BookingBudget } from '@/lib/trkip-format/types/booking'
import type { PersistedBookingBudgetOverride } from '@/domains/budget/models/persisted'
import { isBudgetCategory } from '@/domains/budget/models/budget-types'

type Row = PersistedBookingBudgetOverride

export function bookingBudgetOverrideToRow(row: Row) {
  return {
    booking_id: row.booking_id,
    excluded: row.excluded,
    override_category: row.override_category,
    updated_at: row.updated_at,
  }
}

const isAbsent = (value: unknown): boolean =>
  value === undefined || value === null

/**
 * Reads how a booking counts in the budget. The parser does not check this part
 * of a trip file. A choice that nobody can read is null, also an empty one or one
 * with a typing error, because it must not replace a saved choice.
 */
export function readBookingBudget(source: unknown): BookingBudget | null {
  if (typeof source !== 'object' || source === null || Array.isArray(source)) {
    return null
  }
  const { excluded, category } = source as Record<string, unknown>
  const isReadable =
    (excluded === undefined || typeof excluded === 'boolean') &&
    (isAbsent(category) || isBudgetCategory(category)) &&
    !(excluded === undefined && category === undefined)
  return isReadable ? ({ excluded, category } as BookingBudget) : null
}

export const hasUnreadableBudget = ({ budget }: Booking): boolean =>
  !isAbsent(budget) && readBookingBudget(budget) === null

/** The saved choice stays for the part that the file does not hold. */
export function mapBookingBudget(
  booking: Booking,
  now: string,
  saved?: Row,
): Row | null {
  const choice = readBookingBudget(booking.budget)
  if (!choice) return null
  const { excluded = saved?.excluded === 1, category } = choice
  return {
    booking_id: booking.id,
    excluded: excluded ? 1 : 0,
    override_category:
      category === undefined ? (saved?.override_category ?? null) : category,
    updated_at: now,
  }
}

/**
 * The file always holds both parts. A choice that the person took back is "not
 * excluded" with no category, so a merge clears the old choice on another device.
 */
export const reverseMapBookingBudget = (row: Row): BookingBudget => ({
  excluded: row.excluded === 1,
  category: row.override_category,
})
