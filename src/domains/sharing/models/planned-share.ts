import type { ShareSwitches } from '@/domains/sharing/services/shared-copy'

/** The trip at the last tap on publish, before it has a version number. */
export interface QueuedPublish {
  /** File names and texts, as `serializeFolder` makes them. */
  readonly files: readonly (readonly [string, string])[]
  readonly digest: string
  readonly at: string
}

/** A version that the app sent, or tried to send, and the server did not confirm. */
export interface PendingPublish {
  readonly version: number
  /** The app sends the same bytes again, so that a lost answer costs no version. */
  readonly body: Uint8Array
  readonly digest: string
  readonly at: string
}

/** The last version that the server confirmed. */
export interface PublishedVersion {
  readonly digest: string
  readonly at: string
}

/** The link that the planner has for one trip. */
export interface PlannedShare {
  readonly tripId: string
  readonly linkSecret: string
  /** The last version that the app knows on the server. Zero means none. */
  readonly version: number
  readonly switches: ShareSwitches
  /** Lines that look like a code, and that the planner wants to share. */
  readonly checkedLines: readonly string[]
  readonly published: PublishedVersion | null
  readonly pending: PendingPublish | null
  readonly queued: QueuedPublish | null
  /** The stop waits until the server confirms it. The group sees the trip until then. */
  readonly stop: 'waiting' | 'done' | null
}

export const isWaiting = ({ pending, queued, stop }: PlannedShare): boolean =>
  stop === 'waiting' || (stop === null && Boolean(pending ?? queued))
