// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { linkOfTrip } from '@/domains/sharing/link-of-trip'
import type { PlannerSession } from '@/domains/sharing/services/share-store'
import { createSharing, type Sharing } from '@/domains/sharing/sharing'
import { sampleDevice } from '@test/helpers/backup-device'
import { FakeShareStore, ShareServer } from '@test/helpers/share-server'

const TRIP = 'portugal-sample'
const planner = (plannerId: string): PlannerSession => ({
  plannerId,
  email: `${plannerId}@example.com`,
  refreshToken: 'refresh',
  signInId: plannerId,
})

let sharing: Sharing
vi.mock('@/domains/sharing/share-config', () => ({
  readShareConfig: () => ({ projectId: 'demo', apiKey: 'made-up' }),
}))
vi.mock('@/domains/sharing/sharing', async (original) => ({
  ...(await original<object>()),
  sharingFor: () => sharing,
}))

let db: ISqliteAdapter
let server: ShareServer
let session: PlannerSession | null
beforeEach(async () => {
  ;({ db } = await sampleDevice())
  server = new ShareServer()
  session = planner('anna')
  sharing = createSharing(db, new FakeShareStore(server), {
    load: () => session,
    save: (next) => {
      session = next
    },
  })
})

it('finds no link before the first publish', async () => {
  expect(await linkOfTrip(db, TRIP)).toBeNull()
})

it.each([
  ['anna', null],
  ['ben', 'anna@example.com'],
  [null, 'anna@example.com'],
])('with %s signed in, the link waits for %s', async (who, waitsFor) => {
  await sharing.publisher.publish(TRIP)
  session = who === null ? null : planner(who)
  expect((await linkOfTrip(db, TRIP))?.waitsForSignIn).toBe(waitsFor)
})

it('ends the link of the deleted trip at once', async () => {
  await sharing.publisher.publish(TRIP)
  const link = await linkOfTrip(db, TRIP)
  await db.execute('DELETE FROM trips WHERE id = ?', [TRIP])
  link!.end()
  await expect.poll(() => server.writes.at(-1)?.state).toBe('stopped')
})
