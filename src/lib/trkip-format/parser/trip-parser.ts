// src/lib/trkip-format/parser/trip-parser.ts
import type { Trip } from '../types/trip'
import type { TrkipBudgetPlan } from '../types/budget'
import type { ParseResult, ValidationIssue } from '../types/common'
import type { FrontmatterResult } from './frontmatter'
import { parseFrontmatter } from './frontmatter'
import { validateTripFields } from '../validator/parse-validators'

const KNOWN_TRIP_FIELDS = new Set([
  'type',
  'format_version',
  'name',
  'slug',
  'start_date',
  'end_date',
  'home_currency',
  'destinations',
  'bookings',
  'map',
  'status',
  'budget',
  'tags',
])

/**
 * Parse a raw .trkip trip file string into a Trip object.
 *
 * The returned Trip may contain extra fields beyond the typed properties,
 * accessible via the `[key: string]: unknown` index signature. These fields
 * are unvalidated and MUST be routed through the F1.2 repository layer
 * (which isolates them into `extra_fields` with a size limit) before being
 * treated as trusted application data.
 */
export function parseTrip(
  raw: string,
  preParsed?: FrontmatterResult,
): ParseResult<Trip> {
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

  const { errors, warnings } = validateTripFields(fm.data)

  // Detect unknown fields
  const unknownWarnings: ValidationIssue[] = Object.keys(fm.data)
    .filter((k) => !KNOWN_TRIP_FIELDS.has(k))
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

  const trip: Trip = {
    ...fm.data,
    type: 'trip',
    format_version: fm.data.format_version as string,
    name: fm.data.name as string,
    slug: fm.data.slug as string,
    start_date: fm.data.start_date as string,
    end_date: fm.data.end_date as string,
    home_currency: fm.data.home_currency as string,
    destinations: fm.data.destinations as Trip['destinations'],
    ...(fm.data.budget !== undefined
      ? { budget: fm.data.budget as TrkipBudgetPlan }
      : {}),
    body: fm.body,
  }

  return { data: trip, validation: { errors: [], warnings: allWarnings } }
}
