import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { BookingAttachmentRepository } from '../repositories/BookingAttachmentRepository'
import { AttachmentService } from './AttachmentService'

type Files = Pick<AttachmentService, 'listAttachmentPaths' | 'deleteAttachment'>

let pending = Promise.resolve()

// All tabs use one lock. It covers the gap between staging bytes and committing
// the row, including the time a restore waits for the planner to confirm.
export async function withAttachmentAccess<T>(
  work: () => Promise<T>,
): Promise<T> {
  if (globalThis.navigator?.locks) {
    return await navigator.locks.request('tabiki-attachments', work)
  }
  const next = pending.then(work)
  pending = next.then(
    () => undefined,
    () => undefined,
  )
  return next
}

// Check the committed rows after taking the lock. If any read fails, keep the
// files and try again on the next startup. Never undo a successful database save.
export async function cleanAttachments(
  source: ISqliteAdapter | BookingAttachmentRepository,
  files: Files = new AttachmentService(),
) {
  try {
    await withAttachmentAccess(async () => {
      const paths = await files.listAttachmentPaths()
      if (!paths.length) return
      const rows =
        source instanceof BookingAttachmentRepository
          ? source
          : new BookingAttachmentRepository(source)
      const keep = await rows.referencedPaths()
      for (const path of paths) {
        if (!keep.has(path)) {
          try {
            await files.deleteAttachment(path)
          } catch {
            // A file may still be open. Retry it at startup.
          }
        }
      }
    })
  } catch {
    // A failed scan gives no evidence that a file is safe to remove.
  }
}
