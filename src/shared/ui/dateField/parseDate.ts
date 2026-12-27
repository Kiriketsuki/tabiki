import { addDays, format, isValid, parse } from 'date-fns'

export type ParseDateResult = { ok: true; date: Date } | { ok: false }

function normalizeWhitespace(value: string): string {
  return value.trim().replace(/\s+/g, ' ')
}

function normalizeSlashValue(value: string): string {
  return normalizeWhitespace(value)
    .split('/')
    .map((segment) => String(Number(segment)))
    .join('/')
}

function parseExact(
  input: string,
  token: string,
  {
    referenceDate = new Date(),
    normalize = normalizeWhitespace,
  }: {
    referenceDate?: Date
    normalize?: (value: string) => string
  } = {},
): Date | null {
  const normalized = normalize(input)
  const parsed = parse(normalized, token, referenceDate)

  if (!isValid(parsed)) {
    return null
  }

  return normalize(format(parsed, token)) === normalized ? parsed : null
}

function readText(input: string, yearFrom: Date): ParseDateResult {
  const trimmed = normalizeWhitespace(input)

  if (trimmed.length === 0) {
    return { ok: false }
  }

  const lowered = trimmed.toLowerCase()
  const today = new Date()

  const iso = parseExact(trimmed, 'yyyy-MM-dd')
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
    return {
      ok: true,
      date: addDays(today, Number.parseInt(relative[1] ?? '0', 10)),
    }
  }

  const namedMonthPatterns = ['d MMM yyyy', 'MMM d yyyy'] as const
  for (const token of namedMonthPatterns) {
    const parsed = parseExact(trimmed, token, {
      normalize: (value) => normalizeWhitespace(value).toLowerCase(),
    })
    if (parsed) {
      return { ok: true, date: parsed }
    }
  }

  const slashPatterns = ['d/M/yyyy', 'M/d/yyyy'] as const
  for (const token of slashPatterns) {
    const parsed = parseExact(trimmed, token, {
      normalize: normalizeSlashValue,
    })
    if (parsed) {
      return { ok: true, date: parsed }
    }
  }

  const partialPatterns = ['d/M', 'M/d'] as const
  for (const token of partialPatterns) {
    const parsed = parseExact(trimmed, token, {
      referenceDate: yearFrom,
      normalize: normalizeSlashValue,
    })
    if (parsed) {
      return { ok: true, date: parsed }
    }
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
