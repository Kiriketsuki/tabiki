import type { ISqliteAdapter, SqliteReader } from '@/shared/db/SqliteAdapter'
import type { SqlStatement } from '@/domains/trip-data/builders/statement-builder'
import type { FileCopy } from '@/domains/trip-data/types/import-types'
import { logger } from '@/shared/logger'
import { withAttachmentAccess } from '@/domains/booking/services/attachment-cleanup'
import { PlainError } from './plain-error'
import {
  AttachmentService,
  OldStoreRefusedError,
} from '@/domains/booking/services/AttachmentService'

export type AttachmentFiles = Pick<
  AttachmentService,
  'readAttachment' | 'writeAttachment' | 'deleteAttachment'
>

interface SaveOptions {
  readonly fileCopies?: readonly FileCopy[]
  readonly files?: AttachmentFiles
  readonly check?: (reader: SqliteReader) => Promise<void>
}

/**
 * Copies the attached files and saves the rows. Another tab removes each file
 * without a row, so one lock covers both steps. A failed save leaves no new file.
 */
export function saveWithFiles(
  db: ISqliteAdapter,
  statements: readonly SqlStatement[],
  { fileCopies = [], files = new AttachmentService(), check }: SaveOptions = {},
): Promise<void> {
  return withAttachmentAccess(async () => {
    const written = await copyFiles(fileCopies, files)
    try {
      await db.executeBatch([...statements], check)
    } catch (error) {
      await removeFiles(files, written)
      throw error
    }
  })
}

/**
 * A file can be absent, because a trip file from another device brings only the
 * names. The trip still imports, and the booking shows the file as unavailable.
 *
 * Any other error stops the save. The row would name a file that does not exist,
 * and the cleanup would then remove the real one. A browser that refuses the older
 * file store stops only a copy of a file that this trip already has. In each other
 * case, the row of the other trip stays and keeps its file.
 */
async function copyFiles(
  copies: readonly FileCopy[],
  files: AttachmentFiles,
): Promise<string[]> {
  const written: string[] = []
  for (const { from, saved, to, filename } of copies) {
    // A file that is already at its place stays as it is.
    if (await hasFile(files, to)) continue
    try {
      const file = await readFirst(files, from, saved)
      if (!file) continue
      await files.writeAttachment(to, file)
      written.push(to)
    } catch (cause) {
      await removeFiles(files, written)
      throw new PlainError(
        `Tabiki could not copy the file "${filename}". Try the import again.`,
        { cause },
      )
    }
  }
  return written
}

const removeFiles = (
  files: AttachmentFiles,
  paths: readonly string[],
): Promise<unknown> =>
  Promise.allSettled(paths.map((path) => files.deleteAttachment(path)))

async function readFirst(
  files: AttachmentFiles,
  paths: readonly string[],
  saved: readonly string[],
): Promise<Blob | null> {
  for (const path of paths) {
    const file = await readIfPresent(files, path, saved.includes(path))
    if (file) return file
  }
  return null
}

/** A path without a folder or with a wrong name cannot have a file either. */
async function readIfPresent(
  files: AttachmentFiles,
  path: string,
  isSaved: boolean,
): Promise<Blob | null> {
  if (path.split('/').filter(Boolean).length < 2) return null
  try {
    return await files.readAttachment(path)
  } catch (error) {
    const isAbsent =
      error instanceof TypeError ||
      (error instanceof OldStoreRefusedError && !isSaved) ||
      (error instanceof DOMException && error.name === 'NotFoundError')
    if (isAbsent) return null
    throw error
  }
}

/**
 * Names the attached files of a trip that are not on this device. A trip file
 * holds only their names, so an import from another device brings none of them. A
 * small picture belongs to its file and does not count.
 *
 * A file that the app cannot open also counts as missing. Safari refuses the older
 * file store in some windows, and the advice to keep the files is right there too.
 */
export async function findMissingFiles(
  db: ISqliteAdapter,
  tripId: string,
  files: AttachmentFiles = new AttachmentService(),
): Promise<string[]> {
  try {
    const rows = await db.execute(
      `SELECT filename, file_path FROM booking_attachments
       WHERE booking_id IN (SELECT id FROM bookings WHERE trip_id = ?)
       ORDER BY filename, id`,
      [tripId],
    )
    const missing: string[] = []
    for (const row of rows) {
      const isHere = await hasFile(files, String(row['file_path']))
      if (!isHere) missing.push(String(row['filename']))
    }
    return missing
  } catch (error) {
    // The trip is already saved, so this must not look like a failed import.
    logger.error('Could not look for missing files.', error)
    return []
  }
}

const hasFile = (files: AttachmentFiles, path: string): Promise<boolean> =>
  files.readAttachment(path).then(
    () => true,
    () => false,
  )
