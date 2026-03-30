export interface ExportOptions {
  readonly md?: boolean
  readonly verify?: boolean
  readonly days?: readonly number[]
}

import type { ComplianceWarning } from '@/lib/trkip-format/obsidian/compliance'

export interface ExportResult {
  readonly files: ReadonlyMap<string, string>
  readonly tripSlug: string
  readonly exportedAt: string
  readonly dayCount: number
  readonly itemCount: number
  readonly verification?: VerificationResult
  readonly complianceWarnings?: readonly ComplianceWarning[]
}

export interface VerificationResult {
  readonly passed: boolean
  readonly mismatches: readonly FieldMismatch[]
}

export interface FieldMismatch {
  readonly file: string
  readonly field: string
  readonly expected: unknown
  readonly actual: unknown
}

export type ExportPhase =
  | 'idle'
  | 'exporting'
  | 'zipping'
  | 'complete'
  | 'error'

export interface SkillPackageResult {
  readonly files: ReadonlyMap<string, string>
  readonly tripSlug: string
  readonly tripName: string
  readonly exportedAt: string
  readonly dayCount: number
  readonly itemCount: number
}

export type SkillPackagePhase = 'idle' | 'building' | 'complete' | 'error'
