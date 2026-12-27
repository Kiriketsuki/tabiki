import { generateNanoid, slugify } from '@/lib/trkip-format/ids/generate-id'
import type { PersistedBookingAttachment } from '@/domains/booking/models/persisted'
import type { BookingAttachmentKind } from '@/domains/booking/models/persisted'
import type { AttachmentWrite } from './attachment.worker'

export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024
const ROOT_DIR = 'trkip-bookings'

// A null request checks support before the planner picks a file.
async function runWriter(input: AttachmentWrite | null): Promise<boolean> {
  const worker = new Worker(
    new URL('./attachment.worker.ts', import.meta.url),
    {
      type: 'module',
    },
  )
  try {
    return await new Promise<boolean>((resolve) => {
      worker.onmessage = (event: MessageEvent<boolean>) => resolve(event.data)
      worker.onerror = worker.onmessageerror = () => resolve(false)
      worker.postMessage(input, input ? [input.bytes] : [])
    })
  } finally {
    worker.terminate()
  }
}

export async function canSaveAttachments(): Promise<boolean> {
  try {
    return await runWriter(null)
  } catch {
    return false
  }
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

async function ensureRootDir(): Promise<FileSystemDirectoryHandle> {
  if (!('storage' in navigator) || !navigator.storage.getDirectory) {
    throw new Error('OPFS is not available in this browser.')
  }

  const root = await navigator.storage.getDirectory()
  return root.getDirectoryHandle(ROOT_DIR, { create: true })
}

async function resolveParentDir(
  parts: readonly string[],
  create: boolean,
): Promise<FileSystemDirectoryHandle> {
  let current = await ensureRootDir()
  for (const part of parts) {
    current = await current.getDirectoryHandle(part, { create })
  }
  return current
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
    const [bookingId, name] = parts
    const parent = await resolveParentDir([bookingId], true)
    try {
      await parent.getFileHandle(name)
      throw new Error('This attachment already exists.')
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'NotFoundError'))
        throw error
    }
    await parent.getFileHandle(name, { create: true })
    try {
      const written = await runWriter({
        directory: ROOT_DIR,
        bookingId,
        name,
        bytes: await file.arrayBuffer(),
      })
      if (!written || (await this.readAttachment(path)).size !== file.size) {
        throw new Error('Tabiki could not save the whole file.')
      }
    } catch (error) {
      await parent.removeEntry(name)
      throw error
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

  async readAttachment(path: string): Promise<Blob> {
    const parts = path.split('/').filter(Boolean)
    if (parts.length < 2) {
      throw new Error(`Invalid attachment path "${path}"`)
    }

    const parent = await resolveParentDir(parts.slice(0, -1), false)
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

    const parent = await resolveParentDir(parts.slice(0, -1), false)
    try {
      await parent.removeEntry(parts.at(-1) as string)
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== 'NotFoundError') {
        throw error
      }
    }
  }

  async deleteAttachmentFiles(
    attachment: PersistedBookingAttachment,
  ): Promise<void> {
    await this.deleteAttachment(attachment.file_path)
    if (attachment.thumbnail_path) {
      await this.deleteAttachment(attachment.thumbnail_path)
    }
  }
}
