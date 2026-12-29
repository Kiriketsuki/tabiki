import { isStorageFull } from './db/storage-full'
import { downloadBlob } from './download'
import { isPhoneApp } from './phone-app'

/** Only these messages can reach the page. An error from a provider can include a path. */
export class FileSaveError extends Error {}

type SaveResult = 'saved' | 'cancelled' | 'shared' | 'download'

/** A name in an imported booking can include a path or a line break. */
function fileName(name: string): string {
  const leaf = name.split(/[\\/]/).pop() ?? ''
  const plain = leaf
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/\.{2,}/g, '.')
    .trim()
  if (!plain || plain === '.') return 'ticket'

  // The iPhone stages the file under this name. Cut at a whole character
  // and leave room for the extension within the 255 bytes of a file name.
  const utf8 = new TextEncoder()
  const room = new Uint8Array(255)
  if (utf8.encodeInto(plain, room).read === plain.length) return plain
  const ending = /\.[^.\s]{1,16}$/u.exec(plain)?.[0] ?? ''
  const space = room.subarray(utf8.encode(ending).length)
  const { read } = utf8.encodeInto(plain, space)
  const stem = plain.slice(0, read).replace(/[.\s]+$/u, '')
  return (stem || 'ticket') + ending
}

/** A browser can start a download. Only the phone apps can confirm a save. */
export async function saveFile(
  blob: Blob,
  name: string,
  { type = blob.type, shareOnWeb = false } = {},
): Promise<SaveResult> {
  if (isPhoneApp()) {
    const { exportOnPhone } =
      await import('@/domains/booking/services/phone-files')
    try {
      return await exportOnPhone(
        blob,
        fileName(name),
        /^[a-zA-Z0-9.+_-]+\/[a-zA-Z0-9.+_-]+$/.test(type)
          ? type
          : 'application/octet-stream',
      )
    } catch (error) {
      const code = (error as { code?: string } | null)?.code
      if (code === 'NEW_NAME')
        throw new FileSaveError(
          'Tabiki could not check that this file is empty. Choose a new name and save again.',
        )
      if (code === 'INCOMPLETE')
        throw new FileSaveError(
          'The save failed. Check the folder you chose. The file may be incomplete.',
        )
      if (code === 'CLEANUP')
        throw new FileSaveError(
          'Tabiki could not remove its private copy. Open the app again to retry.',
        )
      if (code === 'NO_SPACE' || isStorageFull(error))
        throw new FileSaveError(
          'This phone needs room for two copies of the file. Free some space and try again.',
        )
      throw new Error('The phone could not save the file.')
    }
  }

  if (shareOnWeb) {
    const data = {
      files: [blob instanceof File ? blob : new File([blob], name, { type })],
    }
    try {
      if (navigator.canShare?.(data) && navigator.share) {
        await navigator.share(data)
        return 'shared'
      }
    } catch (error) {
      if (isStorageFull(error)) throw error
      if (error instanceof DOMException && error.name === 'AbortError')
        return 'cancelled'
    }
  }
  downloadBlob(blob, name)
  return 'download'
}
