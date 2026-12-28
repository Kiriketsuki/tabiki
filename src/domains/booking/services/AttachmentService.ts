import { generateNanoid, slugify } from '@/lib/trkip-format/ids/generate-id'
import type {
  BookingAttachmentKind,
  PersistedBookingAttachment,
} from '@/domains/booking/models/persisted'
import { logger } from '@/shared/logger'
import { recordFault } from '@/shared/report-log'
import { attachmentStore } from './attachment-store'

export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024
const ROOT_DIR = 'trkip-bookings'

export function isPdf(
  attachment: Pick<PersistedBookingAttachment, 'mime_type' | 'filename'>,
) {
  return (
    attachment.mime_type === 'application/pdf' ||
    /\.pdf$/i.test(attachment.filename)
  )
}

function splitFilename(filename: string): {
  readonly base: string
  readonly extension: string
} {
  const trimmed = filename.trim()
  const dotIndex = trimmed.lastIndexOf('.')
  if (dotIndex <= 0 || dotIndex === trimmed.length - 1) {
    return { base: trimmed || 'attachment', extension: '' }
  }
  return {
    base: trimmed.slice(0, dotIndex),
    extension: trimmed.slice(dotIndex),
  }
}

function sanitizeFilename(filename: string): string {
  const { base, extension } = splitFilename(filename)
  const safeBase = slugify(base, 48) || 'attachment'
  const safeExtension = extension.replace(/[^a-zA-Z0-9.]/g, '').slice(0, 12)
  return `${Date.now()}-${generateNanoid()}-${safeBase}${safeExtension}`
}

/**
 * The browser refuses the whole older file store, so nobody can look for a file in
 * it. Firefox does this in a private window, and WebKit does it in some windows.
 */
export class OldStoreRefusedError extends Error {}

async function openOldStore(): Promise<FileSystemDirectoryHandle> {
  if (!navigator.storage?.getDirectory)
    throw new DOMException('File not found', 'NotFoundError')
  try {
    const root = await navigator.storage.getDirectory()
    return await root.getDirectoryHandle(ROOT_DIR)
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'NotFoundError')
      throw cause
    throw new OldStoreRefusedError(
      'The browser does not open the older file store.',
      { cause },
    )
  }
}

// Keep the private files that older versions wrote at their original paths.
async function legacyParent(
  parts: readonly string[],
): Promise<FileSystemDirectoryHandle> {
  let parent = await openOldStore()
  for (const part of parts) parent = await parent.getDirectoryHandle(part)
  return parent
}

export interface SaveAttachmentInput {
  readonly bookingId: string
  readonly kind: BookingAttachmentKind
  readonly file: Blob
  readonly filename: string
  readonly mimeType: string
}

export interface SavedAttachmentFile {
  readonly id: string
  readonly kind: BookingAttachmentKind
  readonly filename: string
  readonly mime_type: string
  readonly file_path: string
  readonly thumbnail_path?: string
  readonly size_bytes: number
  readonly created_at: string
}

export class AttachmentService {
  async writeAttachment(path: string, file: Blob): Promise<void> {
    const parts = path.split('/')
    if (parts.length !== 2 || !parts.every(Boolean)) {
      throw new Error('Invalid attachment path.')
    }
    try {
      await (await attachmentStore()).add(path, file)
    } catch (error) {
      recordFault('fault:ticketSave')
      throw error
    }
    // Each new file comes through here: from the person, a backup or an import.
    if (isPdf({ mime_type: file.type, filename: path })) {
      void import('./pdf-viewer')
        .then(({ keepViewer }) => keepViewer())
        .catch((error: unknown) => {
          // The page says it beside the ticket, and the app tries again with a signal.
          logger.error('[tickets] the PDF viewer did not load', error)
        })
    }
  }

  async saveAttachment(
    input: SaveAttachmentInput,
  ): Promise<SavedAttachmentFile> {
    if (input.file.size > MAX_ATTACHMENT_BYTES) {
      throw new Error('Choose a file of 25 MB or less.')
    }

    const storedName = sanitizeFilename(input.filename)
    const path = `${input.bookingId}/${storedName}`
    await this.writeAttachment(path, input.file)

    return {
      id: `attachment-${generateNanoid()}`,
      kind: input.kind,
      filename: input.filename,
      mime_type: input.mimeType || 'application/octet-stream',
      file_path: path,
      size_bytes: input.file.size,
      created_at: new Date().toISOString(),
    }
  }

  /** Call this to open or prepare a ticket. A restore can ask about an absent file. */
  async readTicket(path: string): Promise<Blob> {
    try {
      return await this.readAttachment(path)
    } catch (error) {
      recordFault('fault:ticket')
      throw error
    }
  }

  async readAttachment(path: string): Promise<Blob> {
    const parts = path.split('/').filter(Boolean)
    if (parts.length < 2) {
      throw new Error(`Invalid attachment path "${path}"`)
    }

    const saved = await (await attachmentStore()).get(path)
    if (saved) return saved
    const parent = await legacyParent(parts.slice(0, -1))
    const fileHandle = await parent.getFileHandle(parts.at(-1) as string)
    return fileHandle.getFile()
  }

  async createObjectUrl(path: string): Promise<string> {
    const blob = await this.readAttachment(path)
    return URL.createObjectURL(blob)
  }

  revokeObjectUrl(url: string): void {
    URL.revokeObjectURL(url)
  }

  async deleteAttachment(path: string): Promise<void> {
    const parts = path.split('/').filter(Boolean)
    if (parts.length < 2) return

    if (await (await attachmentStore()).remove(path)) return
    try {
      const parent = await legacyParent(parts.slice(0, -1))
      await parent.removeEntry(parts.at(-1) as string)
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== 'NotFoundError') {
        throw error
      }
    }
  }

  async listAttachmentPaths(): Promise<string[]> {
    // Without a cross-tab lock another tab may be saving a new attachment.
    if (!globalThis.navigator?.locks || !globalThis.indexedDB) return []
    const paths = await (await attachmentStore()).paths()
    const legacy: string[] = []
    try {
      await collectFiles(await legacyParent([]), '', legacy)
    } catch {
      // The browser may not support the old file system. Skip that store.
      return paths
    }
    return paths.concat(legacy)
  }
}

async function collectFiles(
  directory: FileSystemDirectoryHandle,
  prefix: string,
  paths: string[],
) {
  const entries = directory as FileSystemDirectoryHandle &
    AsyncIterable<[string, FileSystemHandle]>
  for await (const [name, entry] of entries) {
    const path = prefix + name
    if (entry.kind === 'file') paths.push(path)
    else
      await collectFiles(
        await directory.getDirectoryHandle(name),
        path + '/',
        paths,
      )
  }
}
