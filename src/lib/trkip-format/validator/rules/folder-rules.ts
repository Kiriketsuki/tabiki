import type { Trip } from '../../types/trip'
import type { Day } from '../../types/day'
import type { ValidationIssue } from '../../types/common'
import type { ValidationRule } from '../types'
import { isValidDate, makeIssue } from '../utils'

export interface FolderInput {
  readonly trip: Trip | null
  readonly days: readonly Day[]
}

export const folderRules: readonly ValidationRule<FolderInput>[] = [
  {
    code: 'MISSING_TRIP',
    severity: 'warning',
    check: ({ trip }) => {
      if (!trip) {
        return makeIssue(
          'MISSING_TRIP',
          'warning',
          'No trip file found in folder',
        )
      }
      return null
    },
  },
  {
    // ORPHAN_DAY is a warning here: structural pre-import lint that flags slug mismatches
    // but does not block further validation. The import-validator uses ORPHAN_DAY as an
    // error because it enforces a stricter import gate where mismatched days must not proceed.
    code: 'ORPHAN_DAY',
    severity: 'warning',
    check: ({ trip, days }) => {
      if (!trip) return null
      const issues: ValidationIssue[] = []
      for (const day of days) {
        if (day.trip !== trip.slug) {
          issues.push(
            makeIssue(
              'ORPHAN_DAY',
              'warning',
              `Day "${day.date}" references trip "${day.trip}" but folder trip slug is "${trip.slug}"`,
              'trip',
              day.trip,
            ),
          )
        }
      }
      return issues.length > 0 ? issues : null
    },
  },
  {
    code: 'DAY_NUM_MISMATCH',
    severity: 'warning',
    check: ({ trip, days }) => {
      if (!trip) return null
      if (!isValidDate(trip.start_date)) return null
      const issues: ValidationIssue[] = []
      for (const day of days) {
        if (!isValidDate(day.date)) continue
        const tripStart = new Date(trip.start_date + 'T00:00:00Z')
        const dayDate = new Date(day.date + 'T00:00:00Z')
        const expectedDayNumber =
          Math.floor((dayDate.getTime() - tripStart.getTime()) / 86400000) + 1
        if (expectedDayNumber > 0 && day.day_number !== expectedDayNumber) {
          issues.push(
            makeIssue(
              'DAY_NUM_MISMATCH',
              'warning',
              `Day "${day.date}" has day_number ${day.day_number} but expected ${expectedDayNumber} based on trip start date`,
              'day_number',
              day.day_number,
            ),
          )
        }
      }
      return issues.length > 0 ? issues : null
    },
  },
  {
    code: 'DAY_COUNT',
    severity: 'warning',
    check: ({ trip, days }) => {
      if (!trip) return null
      if (!isValidDate(trip.start_date) || !isValidDate(trip.end_date))
        return null
      const start = new Date(trip.start_date + 'T00:00:00Z')
      const end = new Date(trip.end_date + 'T00:00:00Z')
      const expectedDays =
        Math.floor((end.getTime() - start.getTime()) / 86400000) + 1
      if (days.length !== expectedDays) {
        return makeIssue(
          'DAY_COUNT',
          'warning',
          `Trip spans ${expectedDays} days but folder contains ${days.length} day files`,
          'days',
          { expected: expectedDays, actual: days.length },
        )
      }
      return null
    },
  },
  {
    code: 'DATE_GAP',
    severity: 'warning',
    check: ({ trip, days }) => {
      if (!trip || days.length < 2) return null
      const sorted = [...days]
        .filter((d) => isValidDate(d.date))
        .sort((a, b) => a.date.localeCompare(b.date))
      const issues: ValidationIssue[] = []
      for (let i = 1; i < sorted.length; i++) {
        const prev = new Date(sorted[i - 1].date + 'T00:00:00Z')
        const curr = new Date(sorted[i].date + 'T00:00:00Z')
        const diffDays = (curr.getTime() - prev.getTime()) / 86400000
        if (diffDays > 1) {
          issues.push(
            makeIssue(
              'DATE_GAP',
              'warning',
              `Gap of ${diffDays - 1} day(s) between ${sorted[i - 1].date} and ${sorted[i].date}`,
              'date',
              { from: sorted[i - 1].date, to: sorted[i].date },
            ),
          )
        }
      }
      return issues.length > 0 ? issues : null
    },
  },
]
