import { ref } from 'vue'
import { localDate, phoneTimeZone } from '@/shared/clock'
import { saveFile } from '@/shared/save-file'
import { rememberBackup, type SavedTrip } from './backup-notes'

export { lastBackup, lastContents, type SavedTrip } from './backup-notes'

const week = 7 * 24 * 60 * 60 * 1000

const contents = new WeakMap<Uint8Array, readonly SavedTrip[]>()

/** Keeps the list of the trips with the file, until the person saves the file. */
export function keepContents<T extends Uint8Array>(
  bytes: T,
  trips: readonly SavedTrip[],
): T {
  contents.set(bytes, trips)
  return bytes
}

/** Goes up after each backup and each restore, for a part of the page that compares. */
export const backupTurns = ref(0)

export function backupDue(timestamp: number | null) {
  return timestamp !== null && Date.now() - timestamp >= week
}

export async function saveBackup(
  bytes: Uint8Array,
  scope: 'all' | 'trip' = 'all',
) {
  const now = new Date()
  const filename = `tabiki-${scope === 'trip' ? 'trip-' : ''}${localDate(now, phoneTimeZone())}.zip`
  const file = new File([bytes as Uint8Array<ArrayBuffer>], filename, {
    type: 'application/zip',
  })
  const result = await saveFile(file, filename, { shareOnWeb: true })
  if (scope === 'trip' || result === 'cancelled') return result
  rememberBackup(
    String(now.getTime()),
    contents.get(bytes) ?? null,
    result === 'saved',
  )
  backupTurns.value += 1
  return result
}
