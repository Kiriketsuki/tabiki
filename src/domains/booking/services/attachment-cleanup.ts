import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { logger } from '@/shared/logger'
import { requestLock } from '@/shared/page-away'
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
    return await requestLock('tabiki-attachments', {}, work)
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
  {
    files = new AttachmentService(),
    startup = false,
  }: { files?: Files; startup?: boolean } = {},
) {
  try {
    await withAttachmentAccess(async () => {
      const rows =
        source instanceof BookingAttachmentRepository
          ? source
          : new BookingAttachmentRepository(source)
      // After database loss, these files could be the only remaining copies.
      if (startup && !(await rows.hasTrips())) return
      const paths = await files.listAttachmentPaths()
      if (!paths.length) return
      const keep = await rows.referencedPaths()
      for (const path of paths) {
        if (!keep.has(path)) {
          try {
            await files.deleteAttachment(path)
          } catch (error) {
            logger.error('Could not remove an attachment.', error)
          }
        }
      }
    })
  } catch (error) {
    logger.error('Could not check attachment references.', error)
  }
}
