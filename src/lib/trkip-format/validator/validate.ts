import type { Trip } from '../types/trip'
import type { Day } from '../types/day'
import type { ValidationIssue, ValidationResult } from '../types/common'
import type { ValidationRule } from './types'
import { tripRules } from './rules/trip-rules'
import { dayRules } from './rules/day-rules'
import { folderRules, type FolderInput } from './rules/folder-rules'

function runRules<T>(
  rules: readonly ValidationRule<T>[],
  data: T,
): ValidationResult {
  const errors: ValidationIssue[] = []
  const warnings: ValidationIssue[] = []

  for (const rule of rules) {
    const result = rule.check(data)
    if (result === null) continue

    const issues = Array.isArray(result) ? result : [result]
    for (const issue of issues) {
      if (issue.severity === 'error') {
        errors.push(issue)
      } else {
        warnings.push(issue)
      }
    }
  }

  return { errors, warnings }
}

export function validateTrip(trip: Trip): ValidationResult {
  return runRules(tripRules, trip)
}

export function validateDay(day: Day): ValidationResult {
  return runRules(dayRules, day)
}

export function validateFolder(
  trip: Trip | null,
  days: readonly Day[],
): ValidationResult {
  const fileErrors: ValidationIssue[] = []
  const fileWarnings: ValidationIssue[] = []

  // Run file-level validation on trip
  if (trip) {
    const tripResult = validateTrip(trip)
    fileErrors.push(...tripResult.errors)
    fileWarnings.push(...tripResult.warnings)
  }

  // Run file-level validation on each day
  for (const day of days) {
    const dayResult = validateDay(day)
    fileErrors.push(...dayResult.errors)
    fileWarnings.push(...dayResult.warnings)
  }

  // GATING: folder rules only run when file-level errors = 0
  if (fileErrors.length > 0) {
    return { errors: fileErrors, warnings: fileWarnings }
  }

  // Run folder-level cross-file rules
  const input: FolderInput = { trip, days }
  const folderResult = runRules(folderRules, input)

  return {
    errors: [...fileErrors, ...folderResult.errors],
    warnings: [...fileWarnings, ...folderResult.warnings],
  }
}
