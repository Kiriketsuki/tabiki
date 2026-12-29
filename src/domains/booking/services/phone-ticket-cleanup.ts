import type { PhoneSqliteAdapter } from '@/shared/db/PhoneSqliteAdapter'
import { logger } from '@/shared/logger'
import { phoneBackupState } from '@/shared/phone-backup'
import { BookingAttachmentRepository } from '../repositories/BookingAttachmentRepository'
import { cleanAttachments, withAttachmentAccess } from './attachment-cleanup'
import { tripFiles } from './phone-files'

/**
 * Only a confirmed removal permits a check on an empty database. A replacement
 * database can already name tickets, even when the old folder could not move.
 */
export async function checkPhoneTickets(db: PhoneSqliteAdapter) {
  try {
    const opened = db.ticketCheck
    if (opened?.skipCleanup || (await phoneBackupState()).wasRestored !== false)
      return
    if (opened?.filesLeft) logger.error('[phone] old tickets are still here')
    const id = opened?.check
    if (!id) return await cleanAttachments(db, { startup: true })
    await withAttachmentAccess(async () => {
      await db.transaction(async (reader) => {
        const rows = new BookingAttachmentRepository(db)
        const keep = await rows.referencedPaths(reader)
        const { paths } = await tripFiles.list()
        for (const path of paths) {
          if (!keep.has(path)) await tripFiles.remove({ path })
        }
        if ((await tripFiles.list()).paths.some((path) => !keep.has(path)))
          throw new Error('An old ticket stayed.')
      })
      await db.checkedTickets(id)
    })
  } catch {
    // Retry on a later launch. Never log a file name.
    logger.error('[phone] could not check the tickets')
  }
}
