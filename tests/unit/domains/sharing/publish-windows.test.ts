// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { ShareRepository } from '@/domains/sharing/repositories/ShareRepository'
import {
  PublishService,
  type SessionStorage,
} from '@/domains/sharing/services/publish-service'
import {
  deriveShareKeys,
  unlockShare,
} from '@/domains/sharing/services/share-lock'
import type {
  PlannerSession,
  Share,
} from '@/domains/sharing/services/share-store'
import { sampleDevice } from '@test/helpers/backup-device'
import { FakeShareStore, ShareServer } from '@test/helpers/share-server'

// Two windows of one phone, A and B. Each case is one that a review found.
// `two-windows.test.ts` looks for more of them.

const TRIP = 'portugal-sample'
const OFF = { bookingCodes: false, costs: false, notes: false }
const CODES = { ...OFF, bookingCodes: true }
const CODE = 'EXAMPLE1'
const planner = (plannerId: string): PlannerSession => ({
  plannerId,
  email: `${plannerId}@example.com`,
  refreshToken: plannerId,
})

describe('a publish in two windows', () => {
  let server: ShareServer
  let phone: Awaited<ReturnType<typeof sampleDevice>>
  let shares: ShareRepository
  let session: PlannerSession | null
  let a: ReturnType<typeof openWindow>
  let b: ReturnType<typeof openWindow>

  const openWindow = () => {
    const store = new FakeShareStore(server)
    const sessions: SessionStorage = {
      load: () => session,
      save: (next) => {
        session = next
      },
    }
    return { store, app: new PublishService({ shares, store, sessions }) }
  }

  beforeEach(async () => {
    server = new ShareServer()
    phone = await sampleDevice()
    shares = new ShareRepository(phone.db)
    session = planner('anna')
    a = openWindow()
    b = openWindow()
  })

  const find = async () => (await shares.find(TRIP))!
  const rename = (name: string) =>
    phone.sql.prepare('UPDATE trips SET name = ? WHERE id = ?').run(name, TRIP)
  /** The publish waits for its token now. The next step is to send the bytes. */
  const waitsForToken = async (store: FakeShareStore) => {
    await expect.poll(() => store.lastSignal).toBeDefined()
    store.lastSignal = undefined
  }
  /** Holds one kind of wait until the returned function runs. */
  const hold = (store: FakeShareStore, wait: 'tokenDelay' | 'answerDelay') => {
    let release = () => {}
    store.lastSignal = undefined
    store[wait] = new Promise((resolve) => {
      release = resolve
    })
    return release
  }
  const open = async (share: Share): Promise<string> => {
    if (share.state === 'stopped') return 'stopped'
    const keys = await deriveShareKeys((await find()).linkSecret)
    const files = await unlockShare(share.body, keys, share.version)
    return [...files.values()].join('\n')
  }
  const everything = () => Promise.all(server.writes.map(open))
  const now = () => open([...server.shares.values()][0])

  it('1. sends no copy of A after B turned the codes off and published', async () => {
    await a.app.saveSwitches(TRIP, CODES)
    const release = hold(a.store, 'tokenDelay')
    const tap = a.app.publish(TRIP, { switches: CODES })
    await waitsForToken(a.store)
    await b.app.saveSwitches(TRIP, OFF)
    expect(await b.app.publish(TRIP, { switches: OFF })).toEqual({
      kind: 'published',
    })
    release()
    expect(await tap).toEqual({ kind: 'replaced' })
    expect((await everything()).join()).not.toContain(CODE)
    expect(server.writes).toHaveLength(1)
  })

  it('2. sends what the screen showed, and not a switch of another window', async () => {
    await b.app.saveSwitches(TRIP, CODES)
    await a.app.publish(TRIP, { switches: OFF })
    expect(await now()).not.toContain(CODE)
    expect((await find()).switches).toEqual(OFF)
  })

  it('3. sends the text at the tap, also when an older retry still waits', async () => {
    a.store.online = false
    await a.app.publish(TRIP)
    a.store.online = true
    const release = hold(a.store, 'tokenDelay')
    const retry = a.app.resumeAll()
    await waitsForToken(a.store)
    rename('At the tap')
    const tap = a.app.publish(TRIP)
    await waitsForToken(a.store)
    rename('After the tap')
    release()
    await Promise.all([retry, tap])
    expect(await now()).toContain('At the tap')
    expect((await everything()).join()).not.toContain('After the tap')
  })

  it('4. a late answer about version 1 changes nothing', async () => {
    const release = hold(a.store, 'answerDelay')
    const tap = a.app.publish(TRIP)
    await expect.poll(() => server.writes.length).toBe(1)
    await b.app.publish(TRIP, { switches: CODES })
    release()
    expect(await tap).toEqual({ kind: 'replaced' })

    const share = await find()
    expect(share.version).toBe(2)
    await a.app.saveSwitches(TRIP, OFF)
    const trip = await new TripRepository(phone.db).findWithEverything(TRIP)
    expect(await a.app.hasChanges(trip!, await find())).toBe(true)
    await a.app.publish(TRIP, { switches: OFF })
    expect(server.writes).toHaveLength(3)
    expect(await now()).not.toContain(CODE)
  })

  it('4. also not when another phone published version 2 meanwhile', async () => {
    const release = hold(a.store, 'answerDelay')
    const tap = a.app.publish(TRIP)
    await expect.poll(() => server.writes.length).toBe(1)
    const [id] = server.shares.keys()
    const body = new Uint8Array([1])
    server.accept(id, { version: 2, state: 'live', body })
    // B works on the same tap and learns about version 2 first.
    expect(await b.app.resume(TRIP)).toEqual({ kind: 'newer' })
    release()
    expect(await tap).toEqual({ kind: 'newer' })
    expect((await find()).version).toBe(2)
  })

  it.each(['the bytes', 'the stop'])(
    '5. a stop during the first publish holds when %s arrive first',
    async (first) => {
      a.store.givesUp = true
      expect(await a.app.publish(TRIP)).toMatchObject({ kind: 'waiting' })
      const [arrive] = a.store.underway
      if (first === 'the bytes') expect(arrive()).toBe(true)
      expect(await b.app.stop(TRIP)).toEqual({ kind: 'stopped' })
      if (first === 'the stop') expect(arrive()).toBe(false)
      expect(await now()).toBe('stopped')
    },
  )

  it('5. a stop needs no document when no bytes ever left the phone', async () => {
    a.store.online = false
    await a.app.publish(TRIP)
    expect(await b.app.stop(TRIP)).toEqual({ kind: 'stopped' })
    expect(server.writes).toHaveLength(0)
  })

  it('6. a deleted trip does not leave the phone any more', async () => {
    const release = hold(a.store, 'tokenDelay')
    const tap = a.app.publish(TRIP)
    await waitsForToken(a.store)
    await b.app.deleteTrip(TRIP)
    release()
    expect(await tap).toEqual({ kind: 'replaced' })
    expect(server.writes).toHaveLength(0)
    expect(await shares.find(TRIP)).toBeNull()
  })

  it('6. also when something else than the app deletes the trip', async () => {
    const release = hold(a.store, 'tokenDelay')
    const tap = a.app.publish(TRIP)
    await waitsForToken(a.store)
    await phone.db.execute('DELETE FROM trips WHERE id = ?', [TRIP])
    release()
    expect(await tap).toEqual({ kind: 'replaced' })
    expect(server.writes).toHaveLength(0)
  })

  it.each([null, planner('ben')])(
    '7. sends nothing when the sign-in changes during its renewal: %o',
    async (next) => {
      const release = hold(a.store, 'tokenDelay')
      const tap = a.app.publish(TRIP)
      await waitsForToken(a.store)
      session = next
      release()
      expect((await tap).kind).toBe(next ? 'other-planner' : 'sign-in-needed')
      expect(session).toEqual(next)
      expect(server.writes).toHaveLength(0)
    },
  )

  it('7. a sign-out withdraws what waits, also for a later sign-in', async () => {
    a.store.online = false
    await a.app.publish(TRIP)
    await b.app.signOut()
    session = planner('anna')
    a.store.online = true
    await a.app.resumeAll()
    expect(server.writes).toHaveLength(0)
  })

  describe('a link never stays open behind the back of the planner', () => {
    beforeEach(async () => {
      await a.app.publish(TRIP)
    })

    it('after a delete: the row waits until the server confirms the stop', async () => {
      a.store.online = false
      await a.app.deleteTrip(TRIP)
      expect((await find()).stop).toBe('waiting')
      a.store.online = true
      await a.app.resumeAll()
      expect(server.writes.at(-1)).toEqual({ version: 2, state: 'stopped' })
      expect(await shares.find(TRIP)).toBeNull()
    })

    it('after a delete by something else', async () => {
      await phone.db.execute('DELETE FROM trips WHERE id = ?', [TRIP])
      await b.app.resumeAll()
      expect(server.writes.at(-1)?.state).toBe('stopped')
      expect(await shares.find(TRIP)).toBeNull()
    })

    it('before a wipe: it stops each link or names the trip', async () => {
      a.store.online = false
      expect(await a.app.stopAll()).toEqual([TRIP])
      a.store.online = true
      expect(await a.app.stopAll()).toEqual([])
      expect(server.writes.at(-1)?.state).toBe('stopped')
    })
  })
})
