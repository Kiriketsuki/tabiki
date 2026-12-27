import {
  isFromOther,
  isUnsure,
  isWaiting,
  type PlannedShare,
} from '@/domains/sharing/models/planned-share'

export type ShareStatus =
  | 'not-shared'
  | 'published'
  | 'changed'
  | 'from-other'
  | 'unsure'
  | 'waiting'
  | 'stopping'
  | 'stopped'

export function shareStatusOf(
  share: PlannedShare | null,
  hasChanges: boolean,
): ShareStatus {
  if (!share) return 'not-shared'
  if (share.stop === 'done') return 'stopped'
  if (share.stop === 'waiting') return 'stopping'
  if (isWaiting(share)) return 'waiting'
  if (isUnsure(share)) return 'unsure'
  if (share.version === 0) return 'not-shared'
  if (isFromOther(share)) return 'from-other'
  return hasChanges ? 'changed' : 'published'
}
