// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { PlanSnapshotRepository } from '@/domains/today/repositories/PlanSnapshotRepository'
import { TestPlanService } from '@/domains/today/services/TestPlanService'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { ShareRepository } from '@/domains/sharing/repositories/ShareRepository'
import {
  NOTHING_EXTRA,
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
const SESSION = {
  plannerId: 'planner',
  email: 'planner@example.com',
  refreshToken: 'refresh',
  signInId: 'first',
}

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
    now: () => new Date('2027-05-10T06:05:00Z'),
  })
  const rename = (name: string) =>
    sql.prepare('UPDATE trips SET name = ? WHERE id = ?').run(name, TRIP)
  const hasChanges = async () =>
    service.hasChanges(
      (await trips.findWithEverything(TRIP))!,
      (await shares.find(TRIP))!,
    )
  const testDay = new TestPlanService(new PlanSnapshotRepository(db))
  const setTime = (time: string) =>
    sql
      .prepare("UPDATE items SET time_start = ? WHERE id = 'arrive-lisbon'")
      .run(time)
  return {
    ...{ shares, store, sessions, service, rename, hasChanges },
    ...{ testDay, setTime },
  }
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
      const save = (await phone.shares.find(TRIP))!
      await second.shares.transact(TRIP, () => ({ save, result: null }))
      phone.rename('First phone')
      await phone.service.publish(TRIP)
      second.rename('Second phone')
    })

    it('asks before it replaces the version of the other phone', async () => {
      expect(await second.service.publish(TRIP)).toEqual({ kind: 'newer' })
      expect(await nameOnServer()).toBe('First phone')
      // The question stays until the planner answers it.
      expect(await second.service.publish(TRIP)).toEqual({ kind: 'newer' })
      expect(await second.service.resume(TRIP)).toBeNull()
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
      expect(await second.service.publish(TRIP)).toEqual({ kind: 'newer' })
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

  describe('while the app sends a waiting publish by itself', () => {
    let release: () => void

    beforeEach(async () => {
      phone.store.online = false
      await phone.service.publish(TRIP)
      phone.store.online = true
      phone.store.delay = new Promise((resolve) => {
        release = resolve
      })
    })

    it('does not lose a tap', async () => {
      const background = phone.service.resumeAll()
      phone.rename('Tapped meanwhile')
      const tap = phone.service.publish(TRIP)
      release()
      await Promise.all([background, tap])
      expect(await nameOnServer()).toBe('Tapped meanwhile')
    })

    it.each([
      ['a new name', 'Ben', 'planner_name: Ben'],
      ['no name', '', null],
    ])(
      'sends %s that the planner chose after the tap',
      async (_, name, line) => {
        release()
        await phone.service.resumeAll()
        phone.store.online = false
        phone.rename('Changed before the tap')
        const switches = { ...NOTHING_EXTRA, plannerName: 'Ana' }
        await phone.service.publish(TRIP, { switches })
        const { files } = (await phone.shares.find(TRIP))!.queued!
        expect(files.join()).toContain('planner_name: Ana')
        const before = server.writes.length

        phone.rename('Changed after the tap')
        await phone.service.savePlannerName(TRIP, name)
        phone.store.online = true
        await phone.service.resumeAll()
        expect(server.writes).toHaveLength(before + 1)
        const sent = await read()
        const text = [...sent.values()].join('\n')
        expect(text).not.toContain('Ana')
        if (line) expect(text).toContain(line)
        else expect(text).not.toContain('planner_name')
        // All other lines are those of the tap.
        const others = (all: string) =>
          all.split('\n').filter((each) => !each.startsWith('planner_name'))
        for (const [file, old] of files)
          expect(others(sent.get(file)!)).toEqual(others(old))
      },
    )

    it.each([
      ['Ana', 'Ben'],
      ['', 'Ben'],
      ['Ana', ''],
    ])('shows no change after "%s" went out as "%s"', async (first, second) => {
      release()
      await phone.service.resumeAll()
      phone.store.online = false
      phone.rename('Changed before the tap')
      const switches = { ...NOTHING_EXTRA, plannerName: first || undefined }
      await phone.service.publish(TRIP, { switches })
      await phone.service.savePlannerName(TRIP, second)
      phone.store.online = true
      await phone.service.resumeAll()
      expect(await phone.hasChanges()).toBe(false)
    })

    it('sends nothing after a changed switch', async () => {
      const background = phone.service.resumeAll()
      await new Promise((resolve) => setTimeout(resolve, 20))
      const costs = { bookingCodes: false, costs: true, notes: false }
      await phone.service.saveSwitches(TRIP, costs)
      release()
      await background
      expect((await phone.shares.find(TRIP))!.switches).toEqual(costs)
      expect(server.writes).toHaveLength(0)
    })
  })

  describe('during a test day', () => {
    const startTest = () => phone.testDay.start(TRIP, 'Portugal', '2027-05-10')
    const published = { kind: 'published' }
    const plan = async () => [...(await read()).values()].join()

    it('sends nothing when the test changed the plan', async () => {
      await startTest()
      phone.setTime('23:11')
      expect(await phone.service.publish(TRIP)).toEqual({ kind: 'test-day' })
      await phone.service.resumeAll()
      expect(server.writes).toHaveLength(0)
    })

    it('takes a waiting publish back at a tap during the test', async () => {
      phone.store.online = false
      await phone.service.publish(TRIP)
      await startTest()
      phone.setTime('23:11')
      expect(await phone.service.publish(TRIP)).toEqual({ kind: 'test-day' })
      phone.store.online = true
      await phone.service.resumeAll()
      expect(server.writes).toHaveLength(0)
      expect((await phone.shares.find(TRIP))!.queued).toBeNull()
    })

    it('publishes the real plan again after the test', async () => {
      phone.setTime('05:55')
      await startTest()
      phone.setTime('23:11')
      await phone.service.publish(TRIP)
      await phone.testDay.putBack(TRIP)
      expect(await phone.service.publish(TRIP)).toEqual(published)
      expect(await plan()).toContain('05:55')
      expect(await plan()).not.toContain('23:11')
    })

    it('publishes the changes that the planner keeps', async () => {
      await startTest()
      phone.setTime('23:11')
      await phone.testDay.keepChanges(TRIP)
      expect(await phone.service.publish(TRIP)).toEqual(published)
      expect(await plan()).toContain('23:11')
    })

    it('publishes when the test changed nothing', async () => {
      await startTest()
      expect(await phone.service.publish(TRIP)).toEqual(published)
    })

    it('sends a publish from before the test with the real plan', async () => {
      phone.setTime('05:55')
      phone.store.online = false
      await phone.service.publish(TRIP)
      await startTest()
      phone.setTime('23:11')
      phone.store.online = true
      await phone.service.resumeAll()
      expect(await plan()).toContain('05:55')
      expect(await plan()).not.toContain('23:11')
    })

    it('still stops the link', async () => {
      await phone.service.publish(TRIP)
      await startTest()
      phone.setTime('23:11')
      expect(await phone.service.stop(TRIP)).toEqual({ kind: 'stopped' })
    })
  })

  describe('stop', () => {
    const stateOnServer = () => [...server.shares.values()][0]

    beforeEach(async () => {
      await phone.service.publish(TRIP)
    })

    it('replaces the locked trip, and the link never comes back', async () => {
      expect(await phone.service.stop(TRIP)).toEqual({ kind: 'stopped' })
      expect(stateOnServer()).toEqual({ version: 2, state: 'stopped' })
      expect((await phone.shares.find(TRIP))!.stop).toBe('done')
      phone.rename('Edited')
      expect(await phone.service.publish(TRIP)).toEqual({ kind: 'stopped' })
      expect(server.writes).toHaveLength(2)
    })

    it('stays pending with no signal and goes out later by itself', async () => {
      phone.store.online = false
      expect(await phone.service.stop(TRIP)).toEqual({
        kind: 'waiting',
        reason: 'offline',
      })
      expect((await phone.shares.find(TRIP))!.stop).toBe('waiting')
      expect(stateOnServer().state).toBe('live')
      phone.store.online = true
      await phone.service.resumeAll()
      expect(stateOnServer().state).toBe('stopped')
      expect((await phone.shares.find(TRIP))!.stop).toBe('done')
    })

    it('finds a stop that arrived before its answer was lost', async () => {
      phone.store.faults = [null, 'lost answer']
      expect(await phone.service.stop(TRIP)).toMatchObject({ kind: 'waiting' })
      expect((await phone.shares.find(TRIP))!.stop).toBe('waiting')
      expect(await phone.service.resume(TRIP)).toEqual({ kind: 'stopped' })
      expect(server.writes).toHaveLength(2)
    })

    it('never sends a publish while a stop waits', async () => {
      phone.store.online = false
      phone.rename('Edited')
      await phone.service.publish(TRIP)
      await phone.service.stop(TRIP)
      await phone.service.publish(TRIP)
      phone.store.online = true
      await phone.service.resumeAll()
      expect(server.writes.map((share) => share.state)).toEqual([
        'live',
        'stopped',
      ])
    })

    it('also stops a publish that waited and did arrive', async () => {
      phone.rename('Edited')
      phone.store.faults = ['lost answer']
      await phone.service.publish(TRIP)
      expect(await phone.service.stop(TRIP)).toEqual({ kind: 'stopped' })
      expect(stateOnServer()).toEqual({ version: 3, state: 'stopped' })
    })

    it('also stops a version from another phone', async () => {
      const [id] = server.shares.keys()
      server.accept(id, { version: 2, state: 'live', body: new Uint8Array() })
      expect(await phone.service.stop(TRIP)).toEqual({ kind: 'stopped' })
      expect(stateOnServer()).toEqual({ version: 3, state: 'stopped' })
    })

    it('makes room for a new link, and the old one stays closed', async () => {
      await phone.service.saveSwitches(TRIP, { ...NOTHING_EXTRA, costs: true })
      await phone.service.stop(TRIP)
      const before = (await phone.shares.find(TRIP))!
      await phone.service.newLink(TRIP)
      const after = (await phone.shares.find(TRIP))!
      expect(after.linkSecret).not.toBe(before.linkSecret)
      expect(after.ticket).toBe(before.ticket + 1)
      expect(after).toMatchObject({
        version: 0,
        stop: null,
        sent: [],
        checkedLines: [],
        switches: { ...NOTHING_EXTRA, costs: true },
      })
      // The new link waits for a tap.
      await phone.service.resumeAll()
      expect(server.shares.size).toBe(1)

      expect(await phone.service.publish(TRIP)).toEqual({ kind: 'published' })
      expect([...server.shares.values()].map(({ state }) => state)).toEqual([
        'stopped',
        'live',
      ])
    })

    it('makes no new link before the server confirms the stop', async () => {
      const { linkSecret } = (await phone.shares.find(TRIP))!
      await phone.service.newLink(TRIP)
      expect(await phone.shares.find(TRIP)).toMatchObject({
        linkSecret,
        version: 1,
      })
      phone.store.online = false
      await phone.service.stop(TRIP)
      await phone.service.newLink(TRIP)
      expect(await phone.shares.find(TRIP)).toMatchObject({
        linkSecret,
        stop: 'waiting',
      })
    })

    it('keeps the new link when a second window asks for one too', async () => {
      await phone.service.stop(TRIP)
      await phone.service.newLink(TRIP)
      const { linkSecret } = (await phone.shares.find(TRIP))!
      await phone.service.newLink(TRIP)
      await phone.service.publish(TRIP)
      await phone.service.newLink(TRIP)
      expect((await phone.shares.find(TRIP))!.linkSecret).toBe(linkSecret)
    })

    it('waits for a new sign-in when the server refuses the planner', async () => {
      phone.store.faults = [null, 'sign-in-needed']
      expect(await phone.service.stop(TRIP)).toEqual({
        kind: 'sign-in-needed',
      })
      expect((await phone.shares.find(TRIP))!.stop).toBe('waiting')
      phone.sessions.current = SESSION
      expect(await phone.service.resume(TRIP)).toEqual({ kind: 'stopped' })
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

  it('asks for another account when the server refuses this one', async () => {
    phone.store.faults = ['refused']
    expect(await phone.service.publish(TRIP)).toEqual({
      kind: 'not-a-planner',
    })
    expect(phone.sessions.current).toBeNull()
    phone.sessions.current = SESSION
    expect(await phone.service.resume(TRIP)).toEqual({ kind: 'published' })
  })

  it('keeps no publish that is too large', async () => {
    // Letters only, because a digit makes it a line that looks like a code.
    const noise = Array.from({ length: 1_700_000 }, () =>
      String.fromCharCode(97 + Math.floor(Math.random() * 26)),
    ).join('')
    phone.rename(noise)
    expect(await phone.service.publish(TRIP)).toEqual({ kind: 'too-large' })
    expect(await phone.service.resume(TRIP)).toBeNull()
    expect(server.writes).toHaveLength(0)
  })
})
