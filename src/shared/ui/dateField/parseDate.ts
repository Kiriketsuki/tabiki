import {
  addDays,
  makeLocalDate,
  parseIsoDate,
  shortMonthNumber,
} from '@/shared/date-helpers'

export type ParseDateResult = { ok: true; date: Date } | { ok: false }

function normalizeWhitespace(value: string): string {
  return value.trim().replace(/\s+/g, ' ')
}

function parseNamedMonth(input: string): Date | null {
  const dayFirst = /^(\d{1,2}) ([a-z]{3}) (\d{4})$/i.exec(input)
  if (dayFirst) {
    const month = shortMonthNumber(dayFirst[2])
    return month
      ? makeLocalDate(Number(dayFirst[3]), month, Number(dayFirst[1]))
      : null
  }
  const monthFirst = /^([a-z]{3}) (\d{1,2}) (\d{4})$/i.exec(input)
  if (monthFirst) {
    const month = shortMonthNumber(monthFirst[1])
    return month
      ? makeLocalDate(Number(monthFirst[3]), month, Number(monthFirst[2]))
      : null
  }
  return null
}

function parseSlashSegment(segment: string): number | null {
  const trimmed = segment.trim()
  if (!/^\d+$/.test(trimmed)) return null
  return Number(trimmed)
}

function parseSlashDate(input: string, yearFrom: Date): Date | null {
  const parts = input.split('/')
  if (parts.length === 3) {
    const first = parseSlashSegment(parts[0])
    const second = parseSlashSegment(parts[1])
    const year = parseSlashSegment(parts[2])
    if (first === null || second === null || year === null) return null
    return (
      makeLocalDate(year, second, first) ?? makeLocalDate(year, first, second)
    )
  }
  if (parts.length === 2) {
    const first = parseSlashSegment(parts[0])
    const second = parseSlashSegment(parts[1])
    if (first === null || second === null) return null
    const year = yearFrom.getFullYear()
    return (
      makeLocalDate(year, second, first) ?? makeLocalDate(year, first, second)
    )
  }
  return null
}

function readText(input: string, yearFrom: Date): ParseDateResult {
  const trimmed = normalizeWhitespace(input)

  if (trimmed.length === 0) {
    return { ok: false }
  }

  const lowered = trimmed.toLowerCase()
  const today = new Date()

  const iso = parseIsoDate(trimmed)
  if (iso) {
    return { ok: true, date: iso }
  }

  if (lowered === 'today') {
    return { ok: true, date: today }
  }

  if (lowered === 'tomorrow') {
    return { ok: true, date: addDays(today, 1) }
  }

  const relative = /^\+(\d+)d$/.exec(lowered)
  if (relative) {
    const offset = Number.parseInt(relative[1] ?? '0', 10)
    if (!Number.isSafeInteger(offset) || offset > 400_000) return { ok: false }
    return {
      ok: true,
      date: addDays(today, offset),
    }
  }

  const named = parseNamedMonth(trimmed)
  if (named) {
    return { ok: true, date: named }
  }

  const slashed = parseSlashDate(trimmed, yearFrom)
  if (slashed) {
    return { ok: true, date: slashed }
  }

  return { ok: false }
}

const FIRST_YEAR = 1900
const LAST_YEAR = 2199

/**
 * Reads a date that a person typed. A date far from any trip is a typing error, such
 * as "+123456789d", and it counts as unreadable.
 *
 * @param yearFrom A text without a year, such as "18/5", gets the year of this
 *                 date. A form passes the date that the field has now.
 */
export function parseDate(
  input: string,
  yearFrom: Date = new Date(),
): ParseDateResult {
  const result = readText(input, yearFrom)
  if (!result.ok) return result
  // The year of an invalid date is NaN, so this check also stops that one.
  const year = result.date.getFullYear()
  return year >= FIRST_YEAR && year <= LAST_YEAR ? result : { ok: false }
}
