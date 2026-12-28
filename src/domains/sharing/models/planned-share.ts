import type { ShareSwitches } from '@/domains/sharing/services/shared-copy'

/** The copy of one tap on publish. It stays until the server confirms it. */
export interface QueuedPublish {
  /** File names and texts, as `serializeFolder` makes them. */
  readonly files: readonly (readonly [string, string])[]
  readonly at: string
}

/** The queued copy as locked bytes, ready to send. */
export interface PendingPublish {
  readonly version: number
  readonly body: Uint8Array
  /** Says which bytes these are. See `markOf`. */
  readonly mark: string
  readonly digest: string
}

/** Bytes that left this phone, or were about to. */
export interface SentBytes {
  readonly mark: string
  readonly version: number
  /** Two copies with the same content have the same digest. */
  readonly digest: string
  readonly at: string
}

/** The person who tapped. The server accepts a change of the link only from them. */
export interface SharePlanner {
  readonly id: string
  readonly email: string
}

/**
 * The link that the planner has for one trip.
 *
 * All windows of the app share this row, and no window keeps a state of its own. Each
 * act that changes what the group may see takes the next ticket. Work for a tap goes
 * on only while the row still holds the ticket of that tap.
 */
export interface PlannedShare {
  readonly tripId: string
  readonly linkSecret: string
  readonly ticket: number
  /** The highest version that this phone knows on the server. It only goes up. */
  readonly version: number
  /** The bytes that the server holds in that version. */
  readonly serverMark: string | null
  readonly sent: readonly SentBytes[]
  readonly switches: ShareSwitches
  /** Lines that look like a code, and that the planner wants to share. */
  readonly checkedLines: readonly string[]
  readonly planner: SharePlanner | null
  readonly queued: QueuedPublish | null
  readonly pending: PendingPublish | null
  /** The stop waits until the server confirms it. The group sees the trip until then. */
  readonly stop: 'waiting' | 'done' | null
}

/** What a backup holds of a link. Work that waits belongs to the old device. */
export type SavedLink = Omit<PlannedShare, 'ticket' | 'queued' | 'pending'>

/**
 * The link as it comes back from a backup. The planner can have stopped or changed it
 * since then, so the phone forgets what the server holds and asks again.
 *
 * With `isKept`, the trip on the phone is not the trip of the backup. The content of
 * the link then counts as unknown, so a publish first asks the planner.
 */
export const afterRestore = <T extends SavedLink>(
  link: T,
  isKept: boolean,
): T =>
  link.stop
    ? link
    : {
        ...link,
        serverMark: null,
        sent: isKept
          ? link.sent.map((bytes) => ({ ...bytes, mark: '' }))
          : link.sent,
      }

/**
 * A trip has one link here, and a backup can hold another one that is still open. That
 * link gets a row of its own, until the planner stops it or lets it stay. The id names
 * its trip, for the text on the screen.
 */
const OTHER = 'other:'
export const otherLinkId = (tripId: string, mark: string): string =>
  `${OTHER}${tripId}:${mark}`
export const isOtherLink = (id: string): boolean => id.startsWith(OTHER)
export const tripOfLink = (id: string): string =>
  isOtherLink(id) ? id.slice(OTHER.length, id.lastIndexOf(':')) : id

/** The link came back from a backup, and the server did not say yet if it is open. */
export const isUnchecked = ({
  version,
  serverMark,
  stop,
}: Pick<PlannedShare, 'version' | 'serverMark' | 'stop'>): boolean =>
  version > 0 && serverMark === null && stop === null

/** The app has something to send by itself. */
export const isWaiting = ({ queued, stop }: PlannedShare): boolean =>
  stop === 'waiting' || (stop === null && queued !== null)

/** What the server holds, when it came from this phone. */
export const lastPublished = (share: PlannedShare): SentBytes | null =>
  share.sent.find(({ mark }) => mark === share.serverMark) ?? null

/** Another phone published the last version. This phone does not know its content. */
export const isFromOther = (share: PlannedShare): boolean =>
  share.version > 0 && !isUnchecked(share) && lastPublished(share) === null

/** Only the server knows what the group sees. Bytes can still be on their way. */
export const isUnsure = (share: PlannedShare): boolean =>
  isUnchecked(share) ||
  share.sent.some(({ version }) => version > share.version)

/** The group can open the link, or could do it in a moment. */
export const isMaybeOpen = (
  share: Pick<PlannedShare, 'stop' | 'version' | 'sent'>,
): boolean =>
  share.stop !== 'done' && (share.version > 0 || share.sent.length > 0)
