// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { isFromOther } from '@/domains/sharing/models/planned-share'
import { ShareRepository } from '@/domains/sharing/repositories/ShareRepository'
import {
  PublishService,
  type SessionStorage,
} from '@/domains/sharing/services/publish-service'
import {
  deriveShareKeys,
  unlockShare,
} from '@/domains/sharing/services/share-lock'
import type { PlannerSession } from '@/domains/sharing/services/share-store'
import { sampleDevice } from '@test/helpers/backup-device'
import { FakeShareStore, ShareServer } from '@test/helpers/share-server'

// The promise: the group never gets more than the planner chose at the last tap.

const TRIP = 'portugal-sample'
const OFF = { bookingCodes: false, costs: false, notes: false }
const CODES = { ...OFF, bookingCodes: true }
const ANNA: PlannerSession = {
  plannerId: 'anna',
  email: 'anna@example.com',
  refreshToken: 'a',
  signInId: 'a',
}
const BEN: PlannerSession = {
  plannerId: 'ben',
  email: 'ben@example.com',
  refreshToken: 'b',
  signInId: 'b',
}

describe('the group never gets more than the last tap allows', () => {
  let server: ShareServer
  let sql: Awaited<ReturnType<typeof sampleDevice>>['sql']
  let shares: ShareRepository
  let store: FakeShareStore
  let session: PlannerSession | null
  let service: PublishService
  let trips: TripRepository

  const newService = () => {
    const sessions: SessionStorage = {
      load: () => session,
      save: (next) => {
        session = next
      },
    }
    return new PublishService({
      shares,
      store,
      sessions,
    })
  }

  beforeEach(async () => {
    server = new ShareServer()
    const phone = await sampleDevice()
    sql = phone.sql
    shares = new ShareRepository(phone.db)
    trips = new TripRepository(phone.db)
    store = new FakeShareStore(server)
    session = ANNA
    service = newService()
  })

  /** Everything that ever reached the server, readable or not at the end. */
  const everSent = async (): Promise<string> => {
    const { linkSecret } = (await shares.find(TRIP))!
    const keys = await deriveShareKeys(linkSecret)
    const texts = await Promise.all(
      server.writes.map(async (share) =>
        share.state === 'live'
          ? [...(await unlockShare(share.body, keys, share.version)).values()]
          : [],
      ),
    )
    return texts.flat().join('\n')
  }
  const slowNetwork = () => {
    let release = () => {}
    store.delay = new Promise((resolve) => {
      release = resolve
    })
    return () => {
      release()
      store.delay = Promise.resolve()
    }
  }
  const pause = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms))
  const rename = (table: string, id: string, name: string) =>
    sql.prepare(`UPDATE ${table} SET name = ? WHERE id = ?`).run(name, id)

  describe('1. a new tap replaces everything that waits', () => {
    beforeEach(async () => {
      await service.saveSwitches(TRIP, CODES)
      store.online = false
      expect(await service.publish(TRIP)).toMatchObject({ kind: 'waiting' })
      store.online = true
    })

    it.each([0, 1, 5, 20])(
      'also %i ms after a retry started',
      async (milliseconds) => {
        const release = slowNetwork()
        const retry = service.resumeAll()
        await pause(milliseconds)
        await service.saveSwitches(TRIP, OFF)
        const tap = service.publish(TRIP)
        release()
        expect(await tap).toEqual({ kind: 'published' })
        await retry
        expect(await everSent()).not.toContain('EXAMPLE1')
        expect(server.writes).toHaveLength(1)
      },
    )

    it('also when only the tap comes, and no answer of the retry counts', async () => {
      const release = slowNetwork()
      const retry = service.resume(TRIP)
      await pause()
      rename('trips', TRIP, 'Second tap')
      const tap = service.publish(TRIP)
      release()
      expect(await tap).toEqual({ kind: 'published' })
      expect(await retry).toEqual({ kind: 'replaced' })
      expect(await everSent()).toContain('Second tap')
      expect(server.writes).toHaveLength(1)
    })

    it('holds the waiting copy as soon as a switch goes off', async () => {
      await service.saveSwitches(TRIP, OFF)
      await service.resumeAll()
      expect(server.writes).toHaveLength(0)
      expect(await service.publish(TRIP)).toEqual({ kind: 'published' })
      expect(await everSent()).not.toContain('EXAMPLE1')
    })

    it('holds the waiting copy when the new tap finds a line to check', async () => {
      rename('items', 'arrive-lisbon', 'Museum X7K2PQ')
      await service.saveSwitches(TRIP, OFF)
      expect(await service.publish(TRIP)).toMatchObject({ kind: 'check-lines' })
      await service.resumeAll()
      expect(server.writes).toHaveLength(0)
    })

    it('holds it also for a second tab with its own service', async () => {
      const release = slowNetwork()
      const retry = newService().resumeAll()
      await pause()
      await service.saveSwitches(TRIP, OFF)
      release()
      await retry
      expect(server.writes).toHaveLength(0)
    })

    describe('while a retry waits for its token', () => {
      let release: () => void
      let retry: Promise<void>
      beforeEach(async () => {
        store.tokenDelay = new Promise((resolve) => {
          release = resolve
        })
        store.lastSignal = undefined
        retry = service.resumeAll()
        await expect.poll(() => store.lastSignal).toBeDefined()
      })

      it('a tap cancels the request', async () => {
        const signal = store.lastSignal!
        const tap = service.publish(TRIP)
        await expect.poll(() => signal.aborted).toBe(true)
        release()
        await Promise.all([retry, tap])
        expect(server.writes).toHaveLength(1)
      })

      it('a switch that goes off in another tab keeps the bytes', async () => {
        await newService().saveSwitches(TRIP, OFF)
        expect(store.lastSignal!.aborted).toBe(false)
        release()
        await retry
        expect(server.writes).toHaveLength(0)
      })

      it('a stop in another tab keeps the bytes', async () => {
        store.online = false
        const stop = newService().stop(TRIP)
        await pause()
        store.online = true
        release()
        await Promise.all([retry, stop])
        expect(server.writes.map(({ state }) => state)).not.toContain('live')
      })
    })

    it('does not send it after a stop', async () => {
      const release = slowNetwork()
      const retry = service.resumeAll()
      await pause()
      const stop = service.stop(TRIP)
      release()
      expect(await stop).toEqual({ kind: 'stopped' })
      await retry
      expect(server.writes).toHaveLength(0)
    })
  })

  describe('2. only the planner who tapped sends the work', () => {
    beforeEach(async () => {
      store.online = false
      await service.publish(TRIP)
      store.online = true
      session = BEN
    })

    it('waits for the first planner and names the address', async () => {
      await service.resumeAll()
      const needed = { kind: 'other-planner', email: 'anna@example.com' }
      expect(await service.resume(TRIP)).toEqual(needed)
      expect(await service.publish(TRIP)).toEqual(needed)
      expect(server.writes).toHaveLength(0)
      expect(session).toEqual(BEN)
      session = ANNA
      expect(await service.resume(TRIP)).toEqual({ kind: 'published' })
      expect([...server.owners.values()]).toEqual(['anna'])
    })

    it('lets the second planner drop it and start an own link', async () => {
      const before = (await shares.find(TRIP))!.linkSecret
      await service.dropWaiting(TRIP)
      expect(await service.resume(TRIP)).toBeNull()
      expect(await service.publish(TRIP)).toEqual({ kind: 'published' })
      expect((await shares.find(TRIP))!.linkSecret).not.toBe(before)
      expect([...server.owners.values()]).toEqual(['ben'])
    })

    it('keeps a published link with its planner, also for a stop', async () => {
      session = ANNA
      await service.publish(TRIP)
      session = BEN
      const needed = { kind: 'other-planner', email: 'anna@example.com' }
      expect(await service.publish(TRIP, { replace: true })).toEqual(needed)
      expect(await service.stop(TRIP)).toEqual(needed)
      expect((await shares.find(TRIP))!.stop).toBeNull()
      expect(server.writes).toHaveLength(1)
    })

    it('does not sign the second planner out after a slow answer', async () => {
      session = ANNA
      const release = slowNetwork()
      const retry = service.resume(TRIP)
      await pause()
      session = BEN
      release()
      await retry
      expect(session).toEqual(BEN)
    })
  })

  describe('3. and 4. the publish checks the exact copy that it sends', () => {
    const CODE = 'Museum X7K2PQ'

    it('for a first publish, a change and a replace', async () => {
      rename('items', 'arrive-lisbon', CODE)
      const found = {
        kind: 'check-lines',
        lines: [{ place: 'Name of a stop on day 1', text: CODE }],
      }
      expect(await service.publish(TRIP)).toEqual(found)
      expect(server.writes).toHaveLength(0)
      expect(await service.publish(TRIP, { seen: [CODE] })).toEqual({
        kind: 'published',
      })

      rename('items', 'metro-to-hotel', 'Locker AB12CD34')
      expect(await service.publish(TRIP)).toMatchObject({ kind: 'check-lines' })
      const [id] = server.shares.keys()
      const other = { version: 2, state: 'live', body: new Uint8Array([1]) }
      server.shares.set(id, other as never)
      expect(await service.publish(TRIP, { replace: true })).toMatchObject({
        kind: 'check-lines',
        lines: [{ text: 'Locker AB12CD34' }],
      })
      expect(server.writes).toHaveLength(1)
    })

    it('for a line that came after the planner looked', async () => {
      rename('items', 'arrive-lisbon', CODE)
      const seen = [CODE]
      rename('items', 'metro-to-hotel', 'Locker AB12CD34')
      expect(await service.publish(TRIP, { seen })).toMatchObject({
        kind: 'check-lines',
        lines: [{ text: 'Locker AB12CD34' }],
      })
      expect(server.writes).toHaveLength(0)
      expect((await shares.find(TRIP))?.queued ?? null).toBeNull()
    })
  })

  describe('5. the phone claims nothing about the version of another phone', () => {
    beforeEach(async () => {
      await service.publish(TRIP)
      const [id] = server.shares.keys()
      server.accept(id, {
        version: 2,
        state: 'live',
        body: new Uint8Array([1]),
      })
    })
    const claims = async () => {
      const share = (await shares.find(TRIP))!
      const trip = (await trips.findWithEverything(TRIP))!
      return {
        fromOther: isFromOther(share),
        hasChanges: await service.hasChanges(trip, share),
      }
    }

    it('after Keep', async () => {
      rename('trips', TRIP, 'Edited')
      expect(await service.publish(TRIP)).toEqual({ kind: 'newer' })
      await service.dropWaiting(TRIP)
      rename('trips', TRIP, 'Portugal Sample')
      expect(await claims()).toEqual({ fromOther: true, hasChanges: true })
    })

    it('and not even before it tries to publish', async () => {
      await service.look(TRIP)
      expect(await claims()).toEqual({ fromOther: true, hasChanges: true })
    })

    it('until this phone publishes again', async () => {
      await service.look(TRIP)
      expect(await service.publish(TRIP)).toEqual({ kind: 'newer' })
      expect(await service.publish(TRIP, { replace: true })).toEqual({
        kind: 'published',
      })
      expect(await claims()).toEqual({ fromOther: false, hasChanges: false })
    })
  })
})
