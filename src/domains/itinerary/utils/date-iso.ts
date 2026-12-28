/**
 * Pure date-string arithmetic utilities.
 *
 * All functions operate exclusively on ISO-8601 date strings (YYYY-MM-DD).
 * No local-timezone math is used — all arithmetic is done via UTC to avoid
 * DST-induced off-by-one errors (the classic `new Date('2024-03-10')` bug).
 */

/**
 * Add `n` calendar days to an ISO date string and return a new ISO date string.
 *
 * @param dateISO - Source date in "YYYY-MM-DD" format
 * @param n       - Number of days to add (may be negative)
 * @returns New date string in "YYYY-MM-DD" format
 *
 * @example
 * addDaysISO('2024-01-31', 1)  // '2024-02-01'  — month boundary
 * addDaysISO('2024-12-31', 1)  // '2025-01-01'  — year boundary
 * addDaysISO('2024-03-01', -1) // '2024-02-29'  — leap day
 * addDaysISO('2024-07-10', 0)  // '2024-07-10'  — identity
 */
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/

export function addDaysISO(dateISO: string, n: number): string {
  if (typeof dateISO !== 'string' || !ISO_DATE_RE.test(dateISO)) {
    throw new TypeError(
      `addDaysISO: expected 'YYYY-MM-DD', got ${JSON.stringify(dateISO)}`,
    )
  }
  if (!Number.isFinite(n) || !Number.isInteger(n)) {
    throw new TypeError(
      `addDaysISO: expected integer offset, got ${JSON.stringify(n)}`,
    )
  }
  const [year, month, day] = dateISO.split('-').map(Number)
  // Date.UTC treats 1 to 99 as 1901 to 1999. Keep the year from the file.
  const d = new Date(0)
  d.setUTCFullYear(year, month - 1, day + n)
  if (Number.isNaN(d.getTime())) {
    throw new RangeError(`addDaysISO: invalid date ${dateISO}`)
  }
  const y = String(d.getUTCFullYear()).padStart(4, '0')
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${dd}`
}

/** Very old data can hold a day without a date. */
export const isISODate = (value: string): boolean => ISO_DATE_RE.test(value)

const MS_PER_DAY = 24 * 60 * 60 * 1000

/** Number of days from one ISO date to another. It is negative for a date before. */
export const daysBetweenISO = (from: string, to: string): number =>
  Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      MS_PER_DAY,
  )
