// src/lib/trkip-format/parser/day-parser.ts
import type { Day } from '../types/day'
import type { ParseResult, ValidationIssue } from '../types/common'
import type { FrontmatterResult } from './frontmatter'
import { parseFrontmatter } from './frontmatter'
import { validateDayFields } from '../validator/parse-validators'

const KNOWN_DAY_FIELDS = new Set([
  'type',
  'format_version',
  'trip',
  'date',
  'day_number',
  'items',
  'title',
  'cities',
])

/**
 * Parse a raw .trkip day file string into a Day object.
 *
 * The returned Day (and its items) may contain extra fields beyond the typed
 * properties, accessible via the `[key: string]: unknown` index signature.
 * These fields are unvalidated and MUST be routed through the F1.2 repository
 * layer (which isolates them into `extra_fields` with a size limit) before being
 * treated as trusted application data.
 */
export function parseDay(
  raw: string,
  preParsed?: FrontmatterResult,
): ParseResult<Day> {
  const fm = preParsed ?? parseFrontmatter(raw)

  if (fm.error || fm.data === null) {
    return {
      data: null,
      validation: {
        errors: [
          {
            code: 'PARSE_ERROR',
            severity: 'error',
            field: 'frontmatter',
            message: fm.error ?? 'Failed to parse frontmatter',
            line: fm.errorLine,
          },
        ],
        warnings: [],
      },
    }
  }

  const { errors, warnings } = validateDayFields(fm.data)

  const unknownWarnings: ValidationIssue[] = Object.keys(fm.data)
    .filter((k) => !KNOWN_DAY_FIELDS.has(k))
    .map((k) => ({
      code: 'UNKNOWN_FIELD',
      severity: 'warning' as const,
      field: k,
      message: `Unknown field "${k}" — preserved`,
      value: fm.data![k],
    }))

  const allWarnings = [...warnings, ...unknownWarnings]

  if (errors.length > 0) {
    const located = errors.map((e) => ({
      ...e,
      line: fm.lineOf?.(e.field ?? ''),
    }))
    return {
      data: null,
      validation: { errors: located, warnings: allWarnings },
    }
  }

  const day: Day = {
    ...fm.data,
    type: 'day',
    format_version: fm.data.format_version as string,
    trip: fm.data.trip as string,
    date: fm.data.date as string,
    day_number: fm.data.day_number as number,
    items: fm.data.items as Day['items'],
    body: fm.body,
  }

  return { data: day, validation: { errors: [], warnings: allWarnings } }
}
