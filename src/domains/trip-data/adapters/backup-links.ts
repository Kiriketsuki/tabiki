import {
  isMaybeOpen,
  isOtherLink,
  otherLinkId,
  type PlannedShare,
} from '@/domains/sharing/models/planned-share'
import { generateNanoid } from '@/lib/trkip-format/ids/generate-id'

/**
 * A link of the planner in a backup. It has all that is necessary to change or stop
 * the link on another device. Work that still waits stays out, and so does the
 * sign-in, which is not in the database.
 */
export type BackupLink = Pick<
  PlannedShare,
  | 'tripId'
  | 'linkSecret'
  | 'version'
  | 'serverMark'
  | 'sent'
  | 'switches'
  | 'checkedLines'
  | 'planner'
  | 'stop'
>

const toLink = (share: BackupLink): BackupLink => ({
  tripId: share.tripId,
  linkSecret: share.linkSecret,
  version: share.version,
  serverMark: share.serverMark,
  sent: share.sent,
  switches: share.switches,
  checkedLines: share.checkedLines,
  planner: share.planner,
  stop: share.stop,
})

// Nobody ever got a link from a row that nobody used.
const isUsed = (share: BackupLink): boolean =>
  isMaybeOpen(share) || share.stop !== null

/** If the old phone never got an answer, the planner can still stop that link. */
export function linksToRestore(links: readonly BackupLink[]): BackupLink[] {
  return links.filter(isUsed).map((link) => {
    const { tripId, version, stop } = link
    if (version > 0 || stop !== null || isOtherLink(tripId)) return toLink(link)
    return { ...toLink(link), tripId: otherLinkId(tripId, generateNanoid()) }
  })
}

/**
 * Says what the link of a trip is like now. Each act of the planner and each answer of
 * the server gives another text, so two equal texts mean that nothing happened.
 */
export function linkStateOf(
  shares: readonly PlannedShare[],
  tripId: string,
): string | null {
  const share = shares.find((row) => row.tripId === tripId)
  if (!share || !isUsed(share)) return null
  const { ticket, version, sent, stop } = share
  return [ticket, version, sent.length, stop].join()
}

/**
 * Chooses the links for a backup.
 *
 * @param saved The trips in the backup. The link of a trip that the backup had to skip
 * stays out, because the app ends a link without a trip.
 * @param orphans The links whose trip is gone. The planner already chose to end them.
 */
export function linksForBackup(
  shares: readonly PlannedShare[],
  saved: readonly string[],
  orphans: readonly string[],
): BackupLink[] {
  return shares.flatMap((share) => {
    if (orphans.includes(share.tripId)) {
      return isMaybeOpen(share) ? [{ ...toLink(share), stop: 'waiting' }] : []
    }
    const isSaved = isOtherLink(share.tripId) || saved.includes(share.tripId)
    return isUsed(share) && isSaved ? [toLink(share)] : []
  })
}

const isText = (value: unknown): value is string => typeof value === 'string'
const isTextOrNull = (value: unknown) => value === null || isText(value)
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isVersion = (value: unknown) =>
  Number.isSafeInteger(value) && (value as number) >= 0

/** The secret of a link: 32 bytes as text for an address. */
const SECRET = /^[\w-]{43}$/

const isSent = (value: unknown): boolean =>
  isRecord(value) &&
  isText(value['mark']) &&
  isVersion(value['version']) &&
  isText(value['digest']) &&
  isText(value['at'])

const isPlanner = (value: unknown): boolean =>
  value === null ||
  (isRecord(value) && isText(value['id']) && isText(value['email']))

const isSwitches = (value: unknown): boolean =>
  isRecord(value) &&
  ['bookingCodes', 'costs', 'notes'].every(
    (name) => typeof value[name] === 'boolean',
  ) &&
  (value['plannerName'] === undefined || isText(value['plannerName']))

/** A file from outside can hold anything, and a wrong link could break the sharing. */
export function isBackupLink(value: unknown): value is BackupLink {
  if (!isRecord(value)) return false
  const { sent, checkedLines, stop } = value
  return (
    isText(value['tripId']) &&
    isText(value['linkSecret']) &&
    SECRET.test(value['linkSecret']) &&
    isVersion(value['version']) &&
    isTextOrNull(value['serverMark']) &&
    Array.isArray(sent) &&
    sent.every(isSent) &&
    isSwitches(value['switches']) &&
    Array.isArray(checkedLines) &&
    checkedLines.every(isText) &&
    isPlanner(value['planner']) &&
    (stop === null || stop === 'waiting' || stop === 'done')
  )
}
