import { beforeEach, describe, expect, it } from 'vitest'
import { FollowedTripRepository } from '@/domains/sharing/repositories/FollowedTripRepository'
import { ShareRepository } from '@/domains/sharing/repositories/ShareRepository'
import { OpenService } from '@/domains/sharing/services/open-service'
import type { SessionStorage } from '@/domains/sharing/services/publish-service'
import {
  deriveShareKeys,
  unlockShare,
} from '@/domains/sharing/services/share-lock'
import type { PlannerSession } from '@/domains/sharing/services/share-store'
import { createSharing } from '@/domains/sharing/sharing'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { device, sampleDevice } from '@test/helpers/backup-device'
import { newPlanner, newStore, type Person } from './emulator'

const TRIP = 'portugal-sample'

/** One phone of the planner, with a network that can lose the next answer. */
async function newPhone(planner: Person) {
  const { db, sql } = await sampleDevice()
  const network = { losesNextWrite: false, isOnline: true, delay: 0 }
  const store = newStore(async (input, init) => {
    await new Promise((resolve) => setTimeout(resolve, network.delay))
    if (!network.isOnline || init?.signal?.aborted) {
      throw new TypeError('Failed to fetch')
    }
    const response = await fetch(input, init)
    if (init?.method === 'PATCH' && network.losesNextWrite) {
      network.losesNextWrite = false
      throw new TypeError('Failed to fetch')
    }
    return response
  })
  let session: PlannerSession | null = null
  const signIn = async ({ email, password }: Person) => {
    session = await store.signIn(email, password)
  }
  await signIn(planner)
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
    signIn,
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

  it('removes the viewer copy when the phone learns of a stop', async () => {
    const { db } = await device()
    const trips = new TripRepository(db)
    let online = true
    const store = newStore(async (input, init) => {
      if (!online) throw new TypeError('Failed to fetch')
      return fetch(input, init)
    })
    const viewer = new OpenService({
      followed: new FollowedTripRepository(db),
      store,
    })
    expect(await phone.publisher.publish(TRIP)).toEqual({ kind: 'published' })
    const { linkSecret } = (await phone.shares.find(TRIP))!
    const result = await viewer.open(linkSecret)
    if (result.kind !== 'opened') throw new Error(result.problem)
    const { tripId } = result

    online = false
    expect(await phone.publisher.stop(TRIP)).toEqual({ kind: 'stopped' })
    expect(await viewer.check(tripId)).toEqual({
      kind: 'kept',
      problem: 'offline',
    })
    const copy = await trips.findWithEverything(tripId)
    expect(copy?.trip.name).toBe('Portugal Sample')
    expect(copy?.days).toHaveLength(7)

    online = true
    expect(await viewer.check(tripId)).toEqual({ kind: 'stopped' })
    expect((await viewer.findAll()).length).toBe(0)
    expect(await trips.findWithEverything(tripId)).toBeNull()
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

  it('sends no old copy when the planner taps during a slow retry', async () => {
    const codes = { bookingCodes: true, costs: false, notes: false }
    await phone.publisher.saveSwitches(TRIP, codes)
    phone.network.isOnline = false
    await phone.publisher.publish(TRIP)
    phone.network.isOnline = true
    phone.network.delay = 200
    const retry = phone.publisher.resumeAll()
    await phone.publisher.saveSwitches(TRIP, { ...codes, bookingCodes: false })
    expect(await phone.publisher.publish(TRIP)).toEqual({ kind: 'published' })
    await retry
    const { version, trip } = await view()
    expect(version).toBe(1)
    expect(trip).not.toContain('EXAMPLE1')
  })

  it('never sends the work of one planner as another', async () => {
    phone.network.isOnline = false
    await phone.publisher.publish(TRIP)
    phone.network.isOnline = true
    const second = await newPlanner()
    await phone.signIn(second)
    await phone.publisher.resumeAll()
    expect(await phone.publisher.publish(TRIP)).toEqual({
      kind: 'other-planner',
      email: planner.email,
    })
    await expect(view()).rejects.toThrow('No live share')
    await phone.signIn(planner)
    await phone.publisher.resumeAll()
    expect((await view()).version).toBe(1)
  })

  it('asks on a second phone before it replaces a version', async () => {
    await phone.publisher.publish(TRIP)
    const second = await newPhone(planner)
    const save = (await phone.shares.find(TRIP))!
    await second.shares.transact(TRIP, () => ({ save, result: null }))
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
