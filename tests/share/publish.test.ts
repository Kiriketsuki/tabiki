import { beforeEach, describe, expect, it } from 'vitest'
import { ShareRepository } from '@/domains/sharing/repositories/ShareRepository'
import type { SessionStorage } from '@/domains/sharing/services/publish-service'
import {
  deriveShareKeys,
  unlockShare,
} from '@/domains/sharing/services/share-lock'
import type { PlannerSession } from '@/domains/sharing/services/share-store'
import { createSharing } from '@/domains/sharing/sharing'
import { sampleDevice } from '@test/helpers/backup-device'
import { newPlanner, newStore, type Person } from './emulator'

const TRIP = 'portugal-sample'

/** One phone of the planner, with a network that can lose the next answer. */
async function newPhone(planner: Person) {
  const { db, sql } = await sampleDevice()
  const network = { losesNextWrite: false }
  const store = newStore(async (input, init) => {
    const response = await fetch(input, init)
    if (init?.method === 'PATCH' && network.losesNextWrite) {
      network.losesNextWrite = false
      throw new TypeError('Failed to fetch')
    }
    return response
  })
  let session: PlannerSession | null = await store.signIn(
    planner.email,
    planner.password,
  )
  const sessions: SessionStorage = {
    load: () => session,
    save: (next) => {
      session = next
    },
  }
  const rename = (name: string) =>
    sql.prepare('UPDATE trips SET name = ? WHERE id = ?').run(name, TRIP)
  return {
    network,
    rename,
    shares: new ShareRepository(db),
    publisher: createSharing(db, store, sessions).publisher,
  }
}

describe('publish on the emulator', () => {
  let phone: Awaited<ReturnType<typeof newPhone>>
  let planner: Person

  beforeEach(async () => {
    planner = await newPlanner()
    phone = await newPhone(planner)
  })

  /** Opens the link as a viewer, with no sign-in. */
  const view = async () => {
    const { linkSecret } = (await phone.shares.find(TRIP))!
    const keys = await deriveShareKeys(linkSecret)
    const share = await newStore().get(keys.shareId)
    if (share?.state !== 'live') throw new Error('No live share')
    const files = await unlockShare(share.body, keys, share.version)
    return { version: share.version, trip: files.get('trip.trkip') }
  }

  it('publishes the sample trip, and the link opens it', async () => {
    expect(await phone.publisher.publish(TRIP)).toEqual({ kind: 'published' })
    expect(await view()).toEqual({
      version: 1,
      trip: expect.stringContaining('Portugal Sample') as string,
    })
  })

  it('does not publish twice after a lost answer', async () => {
    phone.network.losesNextWrite = true
    // The store asks the server at once, so the planner sees nothing of it.
    expect(await phone.publisher.publish(TRIP)).toEqual({ kind: 'published' })
    expect((await view()).version).toBe(1)
    phone.rename('Edited')
    await phone.publisher.publish(TRIP)
    expect(await view()).toMatchObject({ version: 2 })
  })

  it('asks on a second phone before it replaces a version', async () => {
    await phone.publisher.publish(TRIP)
    const second = await newPhone(planner)
    await second.shares.save((await phone.shares.find(TRIP))!)
    phone.rename('First phone')
    await phone.publisher.publish(TRIP)

    second.rename('Second phone')
    expect(await second.publisher.publish(TRIP)).toEqual({ kind: 'newer' })
    expect((await view()).trip).toContain('First phone')
    await second.publisher.publish(TRIP, { replace: true })
    expect(await view()).toEqual({
      version: 3,
      trip: expect.stringContaining('Second phone') as string,
    })
  })
})
