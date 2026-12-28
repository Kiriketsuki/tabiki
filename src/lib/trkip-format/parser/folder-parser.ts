// src/lib/trkip-format/parser/folder-parser.ts
import type { ParseResult, TripFolder, ValidationIssue } from '../types/common'
import { parseFrontmatter } from './frontmatter'
import { readFieldValues } from './field-values'
import { parseTrip } from './trip-parser'
import { parseDay } from './day-parser'

export function parseFolder(
  files: Map<string, string>,
): ParseResult<TripFolder> {
  const errors: ValidationIssue[] = []
  const warnings: ValidationIssue[] = []

  // Filter to .trkip files only
  const trkipFiles = new Map(
    [...files.entries()].filter(([name]) => name.endsWith('.trkip')),
  )

  // Find and parse trip file
  let tripResult: ReturnType<typeof parseTrip> | null = null
  const dayResults: ReturnType<typeof parseDay>[] = []

  for (const [filename, content] of trkipFiles) {
    // Parse frontmatter once and thread the result to parseTrip/parseDay
    // to avoid redundant YAML parsing
    const peek = readFieldValues(parseFrontmatter(content), filename, warnings)
    if (peek.data?.type === 'trip') {
      if (tripResult !== null) {
        warnings.push({
          code: 'PARSE_ERROR',
          severity: 'warning',
          field: `${filename}:type`,
          message: `Multiple trip files found — "${filename}" overwrites previous trip file`,
        })
      }
      tripResult = parseTrip(content, peek)
      errors.push(
        ...tripResult.validation.errors.map((e) => ({
          ...e,
          file: filename,
          field: `${filename}:${e.field}`,
        })),
      )
      warnings.push(
        ...tripResult.validation.warnings.map((w) => ({
          ...w,
          field: `${filename}:${w.field}`,
        })),
      )
    } else if (peek.error) {
      // Conservative fail-safe: unparseable-frontmatter files have unknown type —
      // they could be corrupted day files, so silently skipping would risk data loss.
      // Files with parseable frontmatter and unrecognized types (below) are safely
      // skipped because we know they are not trip or day files.
      errors.push({
        code: 'PARSE_ERROR',
        severity: 'error',
        field: `${filename}:frontmatter`,
        message: peek.error,
        file: filename,
        line: peek.errorLine,
      })
      dayResults.push({ data: null, validation: { errors: [], warnings: [] } })
    } else if (peek.data?.type === 'day') {
      const dayResult = parseDay(content, peek)
      errors.push(
        ...dayResult.validation.errors.map((e) => ({
          ...e,
          file: filename,
          field: `${filename}:${e.field}`,
        })),
      )
      warnings.push(
        ...dayResult.validation.warnings.map((w) => ({
          ...w,
          field: `${filename}:${w.field}`,
        })),
      )
      dayResults.push(dayResult)
    } else {
      const fileType =
        typeof peek.data?.type === 'string' ? peek.data.type : '(none)'
      warnings.push({
        code: 'INVALID_TYPE',
        severity: 'warning',
        field: `${filename}:type`,
        message: `Unrecognized or missing file type "${fileType}" — skipped`,
        value: peek.data?.type,
      })
    }
  }

  if (tripResult === null || tripResult.data === null) {
    if (tripResult === null) {
      errors.push({
        code: 'MISSING_TRIP',
        severity: 'error',
        field: 'folder',
        message: 'No valid trip file found in folder',
      })
    }
    return { data: null, validation: { errors, warnings } }
  }

  // Check if any day failed
  const failedDays = dayResults.some((d) => d.data === null)
  if (failedDays) {
    return { data: null, validation: { errors, warnings } }
  }

  const trip = tripResult.data
  const days = dayResults
    .map((d) => d.data!)
    .sort((a, b) => a.date.localeCompare(b.date))

  return {
    data: { trip, days },
    validation: { errors, warnings },
  }
}
