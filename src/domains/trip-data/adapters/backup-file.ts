import { isStorageFull } from '@/shared/db/storage-full'
import { downloadZip } from './zip-adapter'

const key = 'tabiki.lastBackup'
const week = 7 * 24 * 60 * 60 * 1000

export function lastBackup(): number | null {
  try {
    const timestamp = Number(localStorage.getItem(key))
    return timestamp > 0 && timestamp <= Date.now() ? timestamp : null
  } catch {
    return null
  }
}

export function backupDue(timestamp: number | null) {
  return timestamp !== null && Date.now() - timestamp >= week
}

export async function saveBackup(
  bytes: Uint8Array,
  scope: 'all' | 'trip' = 'all',
) {
  const now = new Date()
  const filename = `tabiki-${scope === 'trip' ? 'trip-' : ''}${now.toISOString().slice(0, 10)}.zip`
  const file = new File([bytes as Uint8Array<ArrayBuffer>], filename, {
    type: 'application/zip',
  })
  const data = { files: [file] }
  let shared = false
  try {
    if (navigator.canShare?.(data) && navigator.share) {
      await navigator.share(data)
      shared = true
    }
  } catch (error) {
    if (isStorageFull(error)) throw error
    if (error instanceof DOMException && error.name === 'AbortError')
      return 'cancelled'
  }
  if (!shared) downloadZip(file, filename)
  if (scope === 'trip') return shared ? 'shared' : 'download'
  try {
    localStorage.setItem(key, String(now.getTime()))
  } catch {
    // The device can still save a file when the browser blocks local storage.
  }
  return shared ? 'shared' : 'download'
}
