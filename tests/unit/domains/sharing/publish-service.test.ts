// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { ShareRepository } from '@/domains/sharing/repositories/ShareRepository'
import {
  PublishService,
  SHARE_INFO_FILE,
  type SessionStorage,
} from '@/domains/sharing/services/publish-service'
import {
  deriveShareKeys,
  unlockShare,
} from '@/domains/sharing/services/share-lock'
import type { PlannerSession } from '@/domains/sharing/services/share-store'
import { sampleDevice } from '@test/helpers/backup-device'
import { FakeShareStore, ShareServer } from '@test/helpers/share-server'

const TRIP = 'portugal-sample'
const SESSION = { plannerId: 'planner', refreshToken: 'refresh' }

type Sessions = SessionStorage & { current: PlannerSession | null }

async function newPhone(server: ShareServer) {
  const { db, sql } = await sampleDevice()
  const shares = new ShareRepository(db)
  const store = new FakeShareStore(server)
  const sessions: Sessions = {
    current: SESSION,
    load() {
      return this.current
    },
    save(session) {
      this.current = session
    },
  }
  const trips = new TripRepository(db)
  const service = new PublishService({
    shares,
    store,
    sessions,
    findTrip: (id) => trips.findWithEverything(id),
    now: () => new Date('2027-05-10T06:05:00Z'),
  })
  const rename = (name: string) =>
    sql.prepare('UPDATE trips SET name = ? WHERE id = ?').run(name, TRIP)
  const hasChanges = async () =>
    service.hasChanges(
      (await trips.findWithEverything(TRIP))!,
      (await shares.find(TRIP))!,
    )
  return { shares, store, sessions, service, rename, hasChanges }
}

type Phone = Awaited<ReturnType<typeof newPhone>>

describe('PublishService', () => {
  let server: ShareServer
  let phone: Phone

  beforeEach(async () => {
    server = new ShareServer()
    phone = await newPhone(server)
  })

  /** What a viewer with the link reads. */
  const read = async (): Promise<ReadonlyMap<string, string>> => {
    const { linkSecret } = (await phone.shares.find(TRIP))!
    const keys = await deriveShareKeys(linkSecret)
    const share = server.shares.get(keys.shareId)
    if (share?.state !== 'live') throw new Error('No live share')
    return unlockShare(share.body, keys, share.version)
  }
  const nameOnServer = async () =>
    /^name: (.*)$/m.exec((await read()).get('trip.trkip')!)?.[1]

  it('publishes a trip that the link opens', async () => {
    expect(await phone.service.publish(TRIP)).toEqual({ kind: 'published' })
    const files = await read()
    expect(files.get('trip.trkip')).toContain('Portugal Sample')
    expect(JSON.parse(files.get(SHARE_INFO_FILE)!)).toEqual({
      published_at: '2027-05-10T06:05:00.000Z',
    })
    expect(await phone.shares.find(TRIP)).toMatchObject({
      version: 1,
      pending: null,
      queued: null,
    })
  })

  it('knows when the trip has changes that the group does not see', async () => {
    await phone.service.publish(TRIP)
    expect(await phone.hasChanges()).toBe(false)
    phone.rename('Portugal in May')
    expect(await phone.hasChanges()).toBe(true)
    await phone.service.publish(TRIP)
    expect(await phone.hasChanges()).toBe(false)
    expect(await nameOnServer()).toBe('Portugal in May')
  })

  it('keeps the link and takes a changed switch with the next publish', async () => {
    await phone.service.publish(TRIP)
    const { linkSecret } = (await phone.shares.find(TRIP))!
    expect((await read()).get('trip.trkip')).not.toContain('EXAMPLE1')
    await phone.service.saveSwitches(TRIP, {
      bookingCodes: true,
      costs: false,
      notes: false,
    })
    expect(await phone.hasChanges()).toBe(true)
    await phone.service.publish(TRIP)
    expect((await read()).get('trip.trkip')).toContain('EXAMPLE1')
    expect((await phone.shares.find(TRIP))!.linkSecret).toBe(linkSecret)
  })

  it('writes nothing when nothing changed', async () => {
    await phone.service.publish(TRIP)
    expect(await phone.service.publish(TRIP)).toEqual({ kind: 'published' })
    expect(server.writes).toHaveLength(1)
  })

  it('makes one version from two taps at the same moment', async () => {
    await Promise.all([
      phone.service.publish(TRIP),
      phone.service.publish(TRIP),
    ])
    expect(server.writes).toHaveLength(1)
  })

  describe('after a lost answer', () => {
    beforeEach(async () => {
      phone.store.faults = ['lost answer']
      expect(await phone.service.publish(TRIP)).toEqual({
        kind: 'waiting',
        reason: 'unconfirmed',
      })
      expect(server.writes).toHaveLength(1)
    })

    it('does not publish the same trip twice', async () => {
      expect(await phone.service.publish(TRIP)).toEqual({ kind: 'published' })
      expect(server.writes).toHaveLength(1)
      expect((await phone.shares.find(TRIP))!.version).toBe(1)
    })

    it('finds the earlier version by itself', async () => {
      expect(await phone.service.resume(TRIP)).toEqual({ kind: 'published' })
      expect(server.writes).toHaveLength(1)
    })

    it('gives an edit the next number', async () => {
      phone.rename('Edited')
      expect(await phone.service.publish(TRIP)).toEqual({ kind: 'published' })
      expect(server.writes.map((share) => share.version)).toEqual([1, 2])
      expect(await nameOnServer()).toBe('Edited')
    })
  })

  describe('with no signal', () => {
    beforeEach(async () => {
      phone.store.online = false
      expect(await phone.service.publish(TRIP)).toEqual({
        kind: 'waiting',
        reason: 'offline',
      })
    })

    it('remembers the tap and sends it when the signal comes back', async () => {
      phone.store.online = true
      await phone.service.resumeAll()
      expect(await nameOnServer()).toBe('Portugal Sample')
      expect(await phone.service.resume(TRIP)).toBeNull()
    })

    it('sends the trip as it was at the last tap', async () => {
      phone.rename('Second tap')
      await phone.service.publish(TRIP)
      phone.rename('Edited after the tap')
      phone.store.online = true
      await phone.service.resumeAll()
      expect(await nameOnServer()).toBe('Second tap')
      expect(server.writes).toHaveLength(1)
      expect(await phone.hasChanges()).toBe(true)
    })

    it('sends nothing without a sign-in', async () => {
      phone.store.online = true
      phone.sessions.current = null
      await phone.service.resumeAll()
      expect(await phone.service.resume(TRIP)).toEqual({
        kind: 'sign-in-needed',
      })
      expect(server.writes).toHaveLength(0)
    })
  })

  describe('with a second phone', () => {
    let second: Phone

    beforeEach(async () => {
      await phone.service.publish(TRIP)
      second = await newPhone(server)
      await second.shares.save((await phone.shares.find(TRIP))!)
      phone.rename('First phone')
      await phone.service.publish(TRIP)
      second.rename('Second phone')
    })

    it('asks before it replaces the version of the other phone', async () => {
      expect(await second.service.publish(TRIP)).toEqual({ kind: 'newer' })
      expect(await nameOnServer()).toBe('First phone')
      // The question stays until the planner answers it.
      expect(await second.service.publish(TRIP)).toEqual({ kind: 'newer' })
      expect(await second.service.resume(TRIP)).toEqual({ kind: 'newer' })
      expect(await nameOnServer()).toBe('First phone')
    })

    it('replaces it after the planner says so', async () => {
      await second.service.publish(TRIP)
      const result = await second.service.publish(TRIP, { replace: true })
      expect(result).toEqual({ kind: 'published' })
      expect(await nameOnServer()).toBe('Second phone')
      expect((await second.shares.find(TRIP))!.version).toBe(3)
    })

    it('replaces it also with the same trip as before', async () => {
      second.rename('Portugal Sample')
      await second.service.publish(TRIP, { replace: true })
      expect(await nameOnServer()).toBe('Portugal Sample')
    })

    it('sends nothing later when the planner keeps the other version', async () => {
      await second.service.publish(TRIP)
      await second.service.dropWaiting(TRIP)
      expect(await second.service.resume(TRIP)).toBeNull()
      expect(await nameOnServer()).toBe('First phone')
    })
  })

  it('says when the planner stopped the link', async () => {
    await phone.service.publish(TRIP)
    const keys = await deriveShareKeys(
      (await phone.shares.find(TRIP))!.linkSecret,
    )
    server.accept(keys.shareId, { version: 2, state: 'stopped' })
    phone.rename('Edited')
    expect(await phone.service.publish(TRIP)).toEqual({ kind: 'stopped' })
  })

  it('asks for a new sign-in when the server refuses the planner', async () => {
    phone.store.faults = ['refused']
    expect(await phone.service.publish(TRIP)).toEqual({
      kind: 'sign-in-needed',
    })
    expect(phone.sessions.current).toBeNull()
    phone.sessions.current = SESSION
    expect(await phone.service.resume(TRIP)).toEqual({ kind: 'published' })
  })

  it('keeps no publish that is too large', async () => {
    const noise = Array.from({ length: 1_300_000 }, () =>
      Math.floor(Math.random() * 36).toString(36),
    ).join('')
    phone.rename(noise)
    expect(await phone.service.publish(TRIP)).toEqual({ kind: 'too-large' })
    expect(await phone.service.resume(TRIP)).toBeNull()
    expect(server.writes).toHaveLength(0)
  })
})
