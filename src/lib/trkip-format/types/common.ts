export interface ValidationIssue {
  readonly code: string
  readonly message: string
  readonly severity: 'error' | 'warning'
  readonly field?: string
  readonly file?: string
  readonly value?: unknown
}

export interface ValidationResult {
  readonly errors: readonly ValidationIssue[]
  readonly warnings: readonly ValidationIssue[]
}

export interface ParseResult<T> {
  readonly data: T | null
  readonly validation: ValidationResult
}

export interface TripFolder {
  readonly trip: import('./trip').Trip
  readonly days: readonly import('./day').Day[]
}
