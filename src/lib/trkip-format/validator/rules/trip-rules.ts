import type { Trip } from '../../types/trip'
import type { ValidationRule } from '../types'
import { FORMAT_VERSION } from '../../constants'
import { isValidDate, makeIssue } from '../utils'

export const tripRules: readonly ValidationRule<Trip>[] = [
  {
    code: 'MISSING_TYPE',
    severity: 'error',
    check: (trip) => {
      if (!trip.type) {
        return makeIssue('MISSING_TYPE', 'error', 'type is required', 'type')
      }
      return null
    },
  },
  {
    code: 'INVALID_TYPE',
    severity: 'error',
    check: (trip) => {
      if (trip.type && trip.type !== 'trip') {
        return makeIssue(
          'INVALID_TYPE',
          'error',
          'type must be "trip"',
          'type',
          trip.type,
        )
      }
      return null
    },
  },
  {
    code: 'MISSING_VERSION',
    severity: 'error',
    check: (trip) => {
      if (!trip.format_version) {
        return makeIssue(
          'MISSING_VERSION',
          'error',
          'format_version is required',
          'format_version',
        )
      }
      if (trip.format_version !== FORMAT_VERSION) {
        return makeIssue(
          'UNKNOWN_VERSION',
          'warning',
          `Unknown format_version "${trip.format_version}", expected "${FORMAT_VERSION}"`,
          'format_version',
          trip.format_version,
        )
      }
      return null
    },
  },
  {
    code: 'MISSING_DATE',
    severity: 'error',
    check: (trip) => {
      const issues = []
      for (const field of ['start_date', 'end_date'] as const) {
        if (!trip[field]) {
          issues.push(
            makeIssue('MISSING_DATE', 'error', `${field} is required`, field),
          )
        }
      }
      return issues.length > 0 ? issues : null
    },
  },
  {
    code: 'INVALID_DATE',
    severity: 'error',
    check: (trip) => {
      const issues = []
      for (const field of ['start_date', 'end_date'] as const) {
        const val = trip[field]
        if (typeof val === 'string' && val.length > 0 && !isValidDate(val)) {
          issues.push(
            makeIssue(
              'INVALID_DATE',
              'error',
              `${field} must be a valid YYYY-MM-DD date`,
              field,
              val,
            ),
          )
        }
      }
      return issues.length > 0 ? issues : null
    },
  },
  {
    code: 'DATE_ORDER',
    severity: 'warning',
    check: (trip) => {
      if (
        typeof trip.start_date === 'string' &&
        isValidDate(trip.start_date) &&
        typeof trip.end_date === 'string' &&
        isValidDate(trip.end_date) &&
        trip.start_date > trip.end_date
      ) {
        return makeIssue(
          'DATE_ORDER',
          'warning',
          'end_date is before start_date',
          'end_date',
          trip.end_date,
        )
      }
      return null
    },
  },
  {
    code: 'TAGS_PRESENT',
    severity: 'warning',
    check: (trip) => {
      const tags = (trip as Record<string, unknown>).tags
      if (Array.isArray(tags) && tags.length > 0) {
        return makeIssue(
          'TAGS_PRESENT',
          'warning',
          'tags field is present — tags are managed by the application and may be overwritten on import',
          'tags',
          tags,
        )
      }
      return null
    },
  },
]
