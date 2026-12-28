import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { forgetSavedFiles, lostFiles } from '@/shared/incoming-file'
import { logger } from '@/shared/logger'

/** Takes each ticket that has its booking out of the line about lost files. */
export async function checkLostFiles(db: ISqliteAdapter): Promise<void> {
  if (!lostFiles.value.length) return
  try {
    const { BookingAttachmentRepository } =
      await import('@/domains/booking/repositories/BookingAttachmentRepository')
    const tickets = new BookingAttachmentRepository(db)
    await forgetSavedFiles(({ name, size, arrivedAt }) =>
      tickets.hasFileSince(name, size, arrivedAt),
    )
  } catch (error) {
    // The line then names each file, and it asks the person to look at the bookings.
    logger.error('[incoming] nobody knows which lost files are saved', error)
  }
}
