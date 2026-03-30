import type { ValidationIssue } from '../types/common'

export interface ValidationRule<T> {
  readonly code: string
  readonly severity: 'error' | 'warning'
  readonly check: (
    data: T,
  ) => ValidationIssue | readonly ValidationIssue[] | null
}
