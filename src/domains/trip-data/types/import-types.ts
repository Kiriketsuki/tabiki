import type {
  Day,
  Item,
  TripFolder,
  ValidationIssue,
  TripStatus,
} from '@/lib/trkip-format'
import type {
  PersistedTrip,
  PersistedDestination,
  PersistedDay,
  FullTrip,
} from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedPin } from '@/domains/map/models/persisted'
import type {
  PersistedBooking,
  PersistedBookingItemLink,
  PersistedBookingAttachment,
} from '@/domains/booking/models/persisted'
import type {
  PersistedBookingBudgetOverride,
  PersistedBudgetPlan,
  PersistedBudgetCategory,
} from '@/domains/budget/models/persisted'
import type { TripMapBlock } from '@/lib/trkip-format'

// Re-export TripStatus so consumers of this module don't need a separate import
export type { TripStatus }

export type ImportPhase =
  | 'idle'
  | 'validating'
  | 'previewing'
  | 'conflict'
  | 'applying'
  | 'done'
  | 'error'

export interface MappedEntities {
  readonly trip: PersistedTrip
  readonly destinations: readonly PersistedDestination[]
  readonly days: readonly PersistedDay[]
  readonly items: readonly PersistedItem[]
  readonly bookings: readonly PersistedBooking[]
  readonly booking_links: readonly PersistedBookingItemLink[]
  readonly booking_attachments: readonly PersistedBookingAttachment[]
  readonly pins: readonly PersistedPin[]
  readonly tags: readonly string[]
  readonly map?: TripMapBlock | undefined
  readonly budget_plan?: PersistedBudgetPlan | undefined
  readonly budget_categories?: readonly PersistedBudgetCategory[] | undefined
  readonly booking_budget_overrides?: readonly PersistedBookingBudgetOverride[]
}

export interface ImportValidation {
  readonly errors: readonly ValidationIssue[]
  readonly warnings: readonly ValidationIssue[]
}

/** The place of an attached file, and the paths where the file can be now. */
export interface FileCopy {
  /** The first path with a file wins. */
  readonly from: readonly string[]
  /** The paths of `from` that this trip already saved on this device. */
  readonly saved: readonly string[]
  readonly to: string
  readonly filename: string
}

export type ImportResult =
  | {
      readonly status: 'success'
      readonly trip: PersistedTrip
      readonly warnings: readonly ValidationIssue[]
      /** The names of the attached files that are not on this device. */
      readonly missingFiles?: readonly string[]
    }
  | {
      readonly status: 'conflict'
      readonly existing: FullTrip
      readonly incoming: TripFolder
      readonly fileCopies?: readonly FileCopy[]
      readonly warnings: readonly ValidationIssue[]
    }
  | {
      readonly status: 'error'
      readonly errors: readonly ValidationIssue[]
      readonly warnings: readonly ValidationIssue[]
    }

export interface DayConflict {
  readonly date: string
  readonly existingDay: PersistedDay
  readonly incomingDay: Day
  readonly existingItems: readonly PersistedItem[]
  readonly incomingItems: readonly Item[]
}

/**
 * Resolution strategy for a conflicting day during merge.
 *
 * - `'keep-existing'` — retain the existing day and all its items unchanged.
 * - `'take-incoming'` — replace the existing day (metadata + items) with the incoming version.
 * - `{ cherryPick: string[] }` — select specific items from both sides by ID.
 *   **Note:** cherry-pick preserves the existing day's metadata (title, body, cities).
 *   Incoming day metadata is not applied. Taking incoming metadata with cherry-picked
 *   items is not currently supported.
 *   **Ordering:** kept existing items are inserted first (ascending `sort_order` from 0),
 *   followed by kept incoming items (contiguous ascending `sort_order`).
 */
export type DayResolution =
  | 'keep-existing'
  | 'take-incoming'
  | {
      readonly cherryPick: readonly string[]
      /** The only stop of the day moved to another day. */
      readonly mayBeEmpty?: boolean
    }

/** The four ways to give a trip to the import. */
export type InputWay = 'paste' | 'upload' | 'drop'

/** Where a stop on the merge page comes from. */
export type MergeSide = 'yours' | 'incoming'

/**
 * What the person chose for one conflicting day on the merge page. The same stop
 * ID can be on both sides, so each side has its own list of the stops to keep.
 */
export type DayChoice =
  | 'keep-existing'
  | 'take-incoming'
  | Readonly<Record<MergeSide, readonly string[]>>

/** Two stops on the merge page that share a part of the day. */
export interface OverlapEntry {
  readonly itemA: string
  readonly itemB: string
  readonly overlapStart: string
  readonly overlapEnd: string
}

export interface MergePlan {
  readonly tripSlug: string
  readonly incoming: TripFolder
  readonly existing: FullTrip
  readonly newDays: readonly Day[]
  readonly conflictingDays: readonly DayConflict[]
  readonly unchangedDays: readonly string[]
}

/** A reason why a file cannot be read, as the input step shows it. */
export interface ImportFileError {
  /** A limit has its own advice and applies to the whole trip. */
  readonly limit?: boolean
  readonly file?: string
  readonly line?: number
  readonly error: string
}
