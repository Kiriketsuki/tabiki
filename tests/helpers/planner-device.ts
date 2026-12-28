import { ShareRepository } from '@/domains/sharing/repositories/ShareRepository'
import { PublishService } from '@/domains/sharing/services/publish-service'
import type { PlannerSession } from '@/domains/sharing/services/share-store'
import { BackupService } from '@/domains/trip-data/services/backup-service'
import { openAppDatabase } from '@test/helpers/app-database'
import { TRIP } from '@test/helpers/full-sample-trip'
import { FakeShareStore, type ShareServer } from '@test/helpers/share-server'

export const SESSION: PlannerSession = {
  plannerId: 'planner',
  email: 'planner@example.com',
  refreshToken: 'refresh-token-of-the-planner',
  signInId: 'first',
}

/** One browser at one address, with its own database and its own sign-in. */
export async function newDevice(
  server: ShareServer,
  session: PlannerSession | null,
) {
  const app = await openAppDatabase()
  const shares = new ShareRepository(app.db)
  const store = new FakeShareStore(server)
  const sessions = {
    current: session,
    load: () => sessions.current,
    save: (next: PlannerSession | null) => void (sessions.current = next),
  }
  const publisher = new PublishService({ shares, store, sessions })
  const backup = new BackupService(app.db, {
    readAttachment: () => Promise.resolve(new Blob(['abc'])),
    writeAttachment: () => Promise.resolve(),
    deleteAttachment: () => Promise.resolve(),
    listAttachmentPaths: () => Promise.resolve([]),
  })
  const rename = (name: string) =>
    app.db.execute(`UPDATE trips SET name = ? WHERE id = '${TRIP}'`, [name])
  return { ...app, shares, store, sessions, publisher, backup, rename }
}
export type Device = Awaited<ReturnType<typeof newDevice>>
