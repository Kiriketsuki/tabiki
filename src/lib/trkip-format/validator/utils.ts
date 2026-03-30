import type { ValidationIssue } from '../types/common'
import { ITEM_TYPES, TRIP_STATUSES } from '../constants'
import type { ItemType } from '../types/day'
import type { TripStatus } from '../types/trip'

const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

export function isValidDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false
  const d = new Date(value + 'T00:00:00Z')
  return !isNaN(d.getTime()) && d.toISOString().startsWith(value)
}

export function isValidTime(value: string): boolean {
  return TIME_RE.test(value)
}

export function isValidItemType(value: string): value is ItemType {
  return (ITEM_TYPES as readonly string[]).includes(value)
}

export function isValidTripStatus(value: string): value is TripStatus {
  return (TRIP_STATUSES as readonly string[]).includes(value)
}

export function makeIssue(
  code: string,
  severity: 'error' | 'warning',
  message: string,
  field?: string,
  value?: unknown,
): ValidationIssue {
  const base: ValidationIssue = { code, severity, message }
  const withField = field !== undefined ? { ...base, field } : base
  return value !== undefined ? { ...withField, value } : withField
}
