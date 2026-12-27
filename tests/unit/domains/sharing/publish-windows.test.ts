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
import {
  ActsClosedError,
  gateInMemory,
  type ActGate,
} from '@/domains/sharing/services/act-gate'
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
  signInId: `${plannerId}-1`,
})

describe('a publish in two windows', () => {
  let server: ShareServer
  let phone: Awaited<ReturnType<typeof sampleDevice>>
  let shares: ShareRepository
  let session: PlannerSession | null
  let gate: ActGate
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
    const app = new PublishService({ shares, store, sessions, gate })
    return { store, app }
  }

  beforeEach(async () => {
    server = new ShareServer()
    phone = await sampleDevice()
    shares = new ShareRepository(phone.db)
    session = planner('anna')
    gate = gateInMemory()
    a = openWindow()
    b = openWindow()
  })

  const find = async () => (await shares.find(TRIP))!
  /** The delete button does the same. */
  const deleteTrip = async ({ app }: typeof a) => {
    await phone.db.execute('DELETE FROM trips WHERE id = ?', [TRIP])
    await app.endLinkOf(TRIP)
  }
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
    await deleteTrip(b)
    release()
    expect(await tap).toEqual({ kind: 'replaced' })
    expect(server.writes).toHaveLength(0)
    expect(await shares.find(TRIP)).toBeNull()
  })

  it.each(['with', 'without'])(
    '6. also %s the trigger, for any other delete',
    async (kind) => {
      // The look at the trip is a second guard. It must hold on its own too.
      if (kind === 'without') {
        await phone.db.execute('DROP TRIGGER shares_after_trip_delete')
      }
      const release = hold(a.store, 'tokenDelay')
      const tap = a.app.publish(TRIP)
      await waitsForToken(a.store)
      await phone.db.execute('DELETE FROM trips WHERE id = ?', [TRIP])
      release()
      expect(await tap).toEqual({ kind: 'replaced' })
      expect(server.writes).toHaveLength(0)
    },
  )

  it('6. also when a new import brings the same trip back', async () => {
    a.store.online = false
    await a.app.publish(TRIP)
    const trip = phone.sql.prepare('SELECT * FROM trips WHERE id = ?').get(TRIP)
    await phone.db.execute('DELETE FROM trips WHERE id = ?', [TRIP])
    const names = Object.keys(trip!)
    await phone.db.execute(
      `INSERT INTO trips (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`,
      Object.values(trip!),
    )
    a.store.online = true
    await a.app.resumeAll()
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
      await deleteTrip(a)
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
  })

  describe('the delete of all trips', () => {
    const erase = () => phone.db.execute('DELETE FROM trips').then(() => {})
    const never = () => {
      throw new Error('This link must not stay open')
    }

    it('stops each link, and names it when it cannot', async () => {
      await a.app.publish(TRIP)
      a.store.online = false
      const asked: unknown[] = []
      const keep = (open: unknown) => {
        asked.push(open)
        return false
      }
      expect(await a.app.deleteAll(keep, never)).toBe(false)
      expect(asked).toEqual([[TRIP]])
      a.store.online = true
      expect(await a.app.deleteAll(never, erase)).toBe(true)
      expect(server.writes.at(-1)?.state).toBe('stopped')
    })

    it('holds back a first publish whose sign-in takes long', async () => {
      const release = hold(a.store, 'tokenDelay')
      const tap = a.app.publish(TRIP, { switches: CODES })
      await waitsForToken(a.store)
      await b.app.deleteAll(never, async () => {
        release()
        expect(await tap).toEqual({ kind: 'replaced' })
        await erase()
      })
      expect(server.writes).toHaveLength(0)
    })

    it('lets no window start an act before its end', async () => {
      await b.app.deleteAll(never, async () => {
        for (const act of [
          () => a.app.publish(TRIP),
          () => a.app.saveSwitches(TRIP, CODES),
          () => a.app.stop(TRIP),
          () => a.app.dropWaiting(TRIP),
          () => a.app.signOut(),
        ]) {
          await expect(act()).rejects.toThrow(ActsClosedError)
        }
      })
      expect(server.writes).toHaveLength(0)
      expect(session).toEqual(planner('anna'))
      expect(await a.app.publish(TRIP)).toEqual({ kind: 'published' })
    })

    it('still works when nobody can read the links', async () => {
      await phone.db.execute('DROP TABLE shares')
      const asked: unknown[] = []
      const go = (open: unknown) => asked.push(open) > 0
      expect(await a.app.deleteAll(go, () => Promise.resolve())).toBe(true)
      expect(asked).toEqual([null])
    })
  })

  describe('a window that shows another planner', () => {
    const other = { kind: 'other-sign-in', email: 'ben@example.com' }
    beforeEach(() => {
      session = planner('ben')
    })

    it('does not publish as the second planner', async () => {
      expect(await a.app.publish(TRIP, { planner: 'anna' })).toEqual(other)
      expect(await shares.find(TRIP)).toBeNull()
      expect(server.writes).toHaveLength(0)
    })

    it('does not stop, keep or sign out for the second planner', async () => {
      await b.app.publish(TRIP)
      expect(await a.app.stop(TRIP, 'anna')).toEqual(other)
      expect(await a.app.dropWaiting(TRIP, 'anna')).toEqual(other)
      expect(await a.app.signOut('anna')).toEqual(other)
      expect((await find()).stop).toBeNull()
      expect(session).toEqual(planner('ben'))
    })
  })

  describe('a link that the server never took', () => {
    const accepts = (known: string) => {
      const accept = server.accept.bind(server)
      server.accept = (id, share, who) =>
        who === known && accept(id, share, who)
    }

    it('gives the trip a new link for the next planner', async () => {
      accepts('ben')
      expect(await a.app.publish(TRIP)).toEqual({ kind: 'not-a-planner' })
      expect(session).toBeNull()
      const { linkSecret } = await find()
      session = planner('ben')
      const other = { kind: 'other-planner', email: 'anna@example.com' }
      expect(await a.app.publish(TRIP)).toEqual(other)
      expect(await a.app.dropWaiting(TRIP, 'ben')).toBeNull()
      expect(await a.app.publish(TRIP)).toEqual({ kind: 'published' })
      expect((await find()).linkSecret).not.toBe(linkSecret)
      // The old link is closed, so nobody can open it later.
      const states = [...server.shares.values()].map(({ state }) => state)
      expect(states).toEqual(['stopped', 'live'])
    })

    it('frees the trip also after a stop of the refused person', async () => {
      accepts('ben')
      await a.app.publish(TRIP)
      session = planner('anna')
      expect(await a.app.stop(TRIP)).toEqual({ kind: 'not-a-planner' })
      session = planner('ben')
      expect(await a.app.dropWaiting(TRIP, 'ben')).toBeNull()
      expect(await a.app.publish(TRIP)).toEqual({ kind: 'published' })
    })

    it('keeps the link when the first publish did arrive', async () => {
      a.store.givesUp = true
      await a.app.publish(TRIP)
      session = planner('ben')
      expect(a.store.underway[0]()).toBe(true)
      expect(await b.app.dropWaiting(TRIP, 'ben')).toMatchObject({
        kind: 'other-planner',
      })
      expect((await find()).version).toBe(1)
    })

    it('refuses bytes that come after the new link', async () => {
      a.store.givesUp = true
      await a.app.publish(TRIP)
      session = planner('ben')
      expect(await b.app.dropWaiting(TRIP, 'ben')).toBeNull()
      expect(a.store.underway[0]()).toBe(false)
      expect(await b.app.publish(TRIP)).toEqual({ kind: 'published' })
    })

    describe('and a drop that the phone does not see the end of', () => {
      beforeEach(async () => {
        accepts('ben')
        await a.app.publish(TRIP)
        session = planner('ben')
      })
      const freeAgain = async (app: PublishService) => {
        expect((await find()).stop).toBeNull()
        expect(await app.publish(TRIP)).toEqual({ kind: 'published' })
        const states = [...server.shares.values()].map(({ state }) => state)
        expect(states).toEqual(['stopped', 'live'])
      }

      it.each(['resumeAll', 'look'] as const)(
        'frees the trip after a lost signal, with %s',
        async (way) => {
          // The check passes, and the answer of the write does not come.
          a.store.faults = [null, 'lost answer']
          expect(await a.app.dropWaiting(TRIP, 'ben')).toMatchObject({
            kind: 'waiting',
          })
          await a.app[way](TRIP)
          await freeAgain(a.app)
        },
      )

      it('frees the trip after the page closed', async () => {
        const release = hold(a.store, 'answerDelay')
        const drop = a.app.dropWaiting(TRIP, 'ben')
        await expect.poll(() => server.writes.length).toBe(1)
        const next = openWindow()
        await next.app.resumeAll()
        await freeAgain(next.app)
        release()
        expect(await drop).toEqual({ kind: 'replaced' })
        expect((await find()).version).toBe(1)
      })
    })

    it('sends a later tap of the first planner with a new link', async () => {
      a.store.givesUp = true
      await a.app.publish(TRIP)
      session = planner('ben')
      b.store.faults = [null, 'lost answer']
      await b.app.dropWaiting(TRIP, 'ben')
      session = planner('anna')
      expect(await b.app.publish(TRIP)).toEqual({ kind: 'published' })
      expect(a.store.underway[0]()).toBe(false)
      expect([...server.owners.values()]).toEqual(['ben', 'anna'])
      expect(await find()).toMatchObject({ version: 1, stop: null })
    })

    it.each(['no signal', 'a second stranger'])(
      'changes no link with %s, and works later',
      async (problem) => {
        accepts('cleo')
        await a.app.publish(TRIP)
        const before = await find()
        session = planner('ben')
        a.store.online = problem !== 'no signal'
        expect((await a.app.dropWaiting(TRIP, 'ben'))?.kind).toBe(
          problem === 'no signal' ? 'waiting' : 'not-a-planner',
        )
        expect((await find()).linkSecret).toBe(before.linkSecret)
        a.store.online = true
        session = planner('cleo')
        expect(await a.app.dropWaiting(TRIP, 'cleo')).toBeNull()
        expect(await a.app.publish(TRIP)).toEqual({ kind: 'published' })
      },
    )
  })

  describe('an old answer about the sign-in', () => {
    // The Auth emulator gave one token to two sign-ins, so the token stays the same.
    it('does not sign out a newer sign-in, and the stop goes out', async () => {
      await a.app.publish(TRIP, { switches: CODES })
      a.store.refusesToken = true
      const release = hold(a.store, 'tokenDelay')
      rename('Edited')
      const tap = a.app.publish(TRIP)
      await waitsForToken(a.store)
      await b.app.signOut()
      const next = { ...planner('anna'), signInId: 'anna-2' }
      session = next
      b.store.online = false
      expect(await b.app.stop(TRIP)).toMatchObject({ kind: 'waiting' })
      release()
      await tap
      expect(session).toEqual(next)
      b.store.online = true
      await b.app.resumeAll()
      expect(await now()).toBe('stopped')
    })

    it('signs out the sign-in that the server refused', async () => {
      a.store.refusesToken = true
      expect(await a.app.publish(TRIP)).toEqual({ kind: 'sign-in-needed' })
      expect(session).toBeNull()
    })

    it('does not bring an older sign-in back', async () => {
      const release = hold(a.store, 'answerDelay')
      const tap = a.app.publish(TRIP)
      await expect.poll(() => server.writes.length).toBe(1)
      const next = { ...planner('anna'), signInId: 'anna-2' }
      session = next
      release()
      await tap
      expect(session).toEqual(next)
    })
  })
})
