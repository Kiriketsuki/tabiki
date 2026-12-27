import type { ShareSwitches } from '@/domains/sharing/services/shared-copy'

/** The trip at the last tap on publish, before it has a version number. */
export interface QueuedPublish {
  /** Tells two taps apart, also when the trip is the same. */
  readonly id: string
  /** File names and texts, as `serializeFolder` makes them. */
  readonly files: readonly (readonly [string, string])[]
  readonly digest: string
  readonly at: string
}

/** A version that the app sent, or tried to send, and the server did not confirm. */
export interface PendingPublish {
  readonly id: string
  readonly version: number
  /** The app sends the same bytes again, so that a lost answer costs no version. */
  readonly body: Uint8Array
  readonly digest: string
  readonly at: string
  /**
   * True after a newer tap. The app never sends these bytes again. It keeps them only
   * to find out if they arrived earlier.
   */
  readonly isHeld: boolean
}

/** The last version of this phone that the server confirmed. */
export interface PublishedVersion {
  readonly digest: string
  readonly at: string
}

/** The person who tapped. The server accepts a change of the link only from them. */
export interface SharePlanner {
  readonly id: string
  readonly email: string
}

/** The link that the planner has for one trip. */
export interface PlannedShare {
  readonly tripId: string
  readonly linkSecret: string
  /** The last version that the app knows on the server. Zero means none. */
  readonly version: number
  /** Another phone published after this one. The app does not know the content. */
  readonly lastFromOther: boolean
  readonly switches: ShareSwitches
  /** Lines that look like a code, and that the planner wants to share. */
  readonly checkedLines: readonly string[]
  readonly planner: SharePlanner | null
  readonly published: PublishedVersion | null
  readonly pending: PendingPublish | null
  readonly queued: QueuedPublish | null
  /** The stop waits until the server confirms it. The group sees the trip until then. */
  readonly stop: 'waiting' | 'done' | null
}

/** True when the app has something to send by itself. */
export const isWaiting = ({ pending, queued, stop }: PlannedShare): boolean =>
  stop === 'waiting' ||
  (stop === null && (queued !== null || pending?.isHeld === false))
