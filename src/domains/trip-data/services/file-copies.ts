import type { ISqliteAdapter, SqliteReader } from '@/shared/db/SqliteAdapter'
import type { ValidationIssue } from '@/lib/trkip-format'
import type { SqlStatement } from '@/domains/trip-data/builders/statement-builder'
import type { FileCopy } from '@/domains/trip-data/types/import-types'
import { withAttachmentAccess } from '@/domains/booking/services/attachment-cleanup'
import { PlainError } from './plain-error'
import { AttachmentService } from '@/domains/booking/services/AttachmentService'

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
 * It returns a warning for each file that it could not copy.
 */
export function saveWithFiles(
  db: ISqliteAdapter,
  statements: readonly SqlStatement[],
  { fileCopies = [], files = new AttachmentService(), check }: SaveOptions = {},
): Promise<ValidationIssue[]> {
  return withAttachmentAccess(async () => {
    const { written, warnings } = await copyFiles(fileCopies, files)
    try {
      await db.executeBatch([...statements], check)
    } catch (error) {
      await removeFiles(files, written)
      throw error
    }
    return warnings
  })
}

/**
 * A file can be absent, because a trip file from another device brings only the
 * names. The trip still imports, and the booking shows the file as unavailable.
 *
 * Any other error stops the save. The row would name a file that does not exist,
 * and the cleanup would then remove the real one.
 */
async function copyFiles(
  copies: readonly FileCopy[],
  files: AttachmentFiles,
): Promise<{ written: string[]; warnings: ValidationIssue[] }> {
  const written: string[] = []
  const warnings: ValidationIssue[] = []
  for (const { from, to, filename } of copies) {
    // A file that is already at its place stays as it is.
    if (await hasFile(files, to)) continue
    try {
      const file = await readFirst(files, from)
      if (!file) {
        warnings.push({
          code: 'MISSING_FILE',
          severity: 'warning',
          field: 'bookings',
          message: `The file "${filename}" is not on this device`,
        })
        continue
      }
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
  return { written, warnings }
}

const removeFiles = (
  files: AttachmentFiles,
  paths: readonly string[],
): Promise<unknown> =>
  Promise.allSettled(paths.map((path) => files.deleteAttachment(path)))

async function readFirst(
  files: AttachmentFiles,
  paths: readonly string[],
): Promise<Blob | null> {
  for (const path of paths) {
    const file = await readIfPresent(files, path)
    if (file) return file
  }
  return null
}

/** A path without a folder or with a wrong name cannot have a file either. */
async function readIfPresent(
  files: AttachmentFiles,
  path: string,
): Promise<Blob | null> {
  if (path.split('/').filter(Boolean).length < 2) return null
  try {
    return await files.readAttachment(path)
  } catch (error) {
    const isAbsent =
      error instanceof TypeError ||
      (error instanceof DOMException && error.name === 'NotFoundError')
    if (isAbsent) return null
    throw error
  }
}

const hasFile = (files: AttachmentFiles, path: string): Promise<boolean> =>
  files.readAttachment(path).then(
    () => true,
    () => false,
  )
