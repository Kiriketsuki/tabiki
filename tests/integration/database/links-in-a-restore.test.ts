// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { shareStatusOf } from '@/domains/sharing/services/share-status'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { saveFullSampleTrip, TRIP } from '@test/helpers/full-sample-trip'
import { newDevice, SESSION, type Device } from '@test/helpers/planner-device'
import { ShareServer } from '@test/helpers/share-server'

describe('A link of a backup, when the device already has the trip', () => {
  let server: ShareServer
  let old: Device
  /** Another device with the same trip, and no link yet. */
  let next: Device

  beforeEach(async () => {
    server = new ShareServer()
    old = await newDevice(server, SESSION)
    next = await newDevice(server, SESSION)
    await saveFullSampleTrip(old.db)
    await saveFullSampleTrip(next.db)
  })
  afterEach(() => vi.unstubAllGlobals())

  const publish = async (device: Device) =>
    expect(await device.publisher.publish(TRIP)).toEqual({ kind: 'published' })
  const secretOn = async (device: Device) =>
    (await device.shares.find(TRIP))?.linkSecret
  const states = () => [...server.shares.values()].map(({ state }) => state)

  async function statusOn({ db, shares, publisher }: Device) {
    const share = await shares.find(TRIP)
    const trip = await new TripRepository(db).findWithEverything(TRIP)
    const isChanged =
      share !== null && (await publisher.hasChanges(trip!, share))
    return shareStatusOf(share, isChanged)
  }
  /** Restores, and gives the links of the backup that found no place. */
  async function restore(device: Device, archive: Uint8Array) {
    await device.backup.restore(archive, () => false)
    return device.shares.findOtherLinks()
  }

  describe('and the person keeps that trip', () => {
    beforeEach(async () => {
      await publish(old)
      await next.rename('My own trip')
      expect(await restore(next, await old.backup.create())).toEqual([])
    })

    it('a publish asks first, and the group keeps the trip of the backup', async () => {
      expect(await next.publisher.publish(TRIP)).toEqual({ kind: 'newer' })
      expect(server.writes).toHaveLength(1)
      expect(await statusOn(next)).toBe('from-other')

      expect(await next.publisher.publish(TRIP, { replace: true })).toEqual({
        kind: 'published',
      })
      expect(server.writes).toHaveLength(2)
    })

    it('a look at the share screen does not take the question away', async () => {
      await next.publisher.look(TRIP)
      expect(await next.publisher.publish(TRIP)).toEqual({ kind: 'newer' })
    })

    it('a second backup keeps the question', async () => {
      const third = await newDevice(server, SESSION)
      await restore(third, await next.backup.create())
      expect(await third.publisher.publish(TRIP)).toEqual({ kind: 'newer' })
    })

    it('the planner can stop the link', async () => {
      expect(await next.publisher.stop(TRIP)).toEqual({ kind: 'stopped' })
      expect(states()).toEqual(['stopped'])
    })
  })

  it('keeps a separate link after a lost answer', async () => {
    old.store.faults = ['lost answer', 'no signal']
    await old.publisher.publish(TRIP)
    expect(server.writes).toHaveLength(1)
    await next.rename('My own trip')
    const [other] = await restore(next, await old.backup.create())
    expect(other).toMatchObject({ tripName: 'My own trip' })
    await publish(next)
    expect((await secretOn(next)) === (await secretOn(old))).toBe(false)
    expect([...server.shares.values()][0]).toEqual(server.writes[0])
    expect(await next.publisher.endOtherLink(other.id)).toEqual({
      kind: 'stopped',
    })
    expect(states()).toEqual(['stopped', 'live'])
  })

  it('takes the place of a stopped link, so the planner can stop it too', async () => {
    await publish(old)
    await publish(next)
    expect(await next.publisher.stop(TRIP)).toEqual({ kind: 'stopped' })
    expect(await restore(next, await old.backup.create())).toEqual([])
    expect(await secretOn(next)).toBe(await secretOn(old))
    expect(await next.publisher.stop(TRIP)).toEqual({ kind: 'stopped' })
    expect(states()).toEqual(['stopped', 'stopped'])
  })

  it('never opens a link again that this device stopped', async () => {
    await publish(old)
    const archive = await old.backup.create()
    await old.publisher.stop(TRIP)
    await restore(old, archive)
    expect(await statusOn(old)).toBe('stopped')
  })

  describe('and the planner stopped the link after the backup', () => {
    let archive: Uint8Array

    beforeEach(async () => {
      await publish(old)
      archive = await old.backup.create()
      await old.publisher.stop(TRIP)
      await old.publisher.newLink(TRIP)
    })

    it('does not look open without a signal, and then looks stopped', async () => {
      old.store.online = false
      await restore(old, archive)
      await old.publisher.look(TRIP)
      expect(await statusOn(old)).toBe('unchecked')
      old.store.online = true
      await old.publisher.look(TRIP)
      expect(await statusOn(old)).toBe('stopped')
    })

    it('asks the server by itself, also without a sign-in', async () => {
      await restore(next, archive)
      next.sessions.save(null)
      expect(await statusOn(next)).toBe('unchecked')
      await next.publisher.resumeAll()
      expect(await statusOn(next)).toBe('stopped')
    })

    it('a publish says that the link is stopped, and sends nothing', async () => {
      await restore(old, archive)
      const { length } = server.writes
      expect(await old.publisher.publish(TRIP)).toEqual({ kind: 'stopped' })
      expect(server.writes).toHaveLength(length)
    })
  })

  describe('and the device uses another link', () => {
    let archive: Uint8Array
    let id: string

    beforeEach(async () => {
      await publish(old)
      await publish(next)
      archive = await old.backup.create()
      const others = await restore(next, archive)
      expect(others).toMatchObject([
        { tripName: 'Portugal Sample', isStopping: false },
      ])
      id = others[0].id
    })

    it('the planner can stop the link of the backup, and the own link stays', async () => {
      expect(await next.publisher.endOtherLink(id)).toEqual({ kind: 'stopped' })
      expect(states()).toEqual(['stopped', 'live'])
      expect(await next.shares.findOtherLinks()).toEqual([])
      expect(await statusOn(next)).toBe('published')
    })

    it('the app keeps the list, and never stops a link by itself', async () => {
      await next.publisher.resumeAll()
      expect(await next.shares.findOtherLinks()).toHaveLength(1)
      expect(states()).toEqual(['live', 'live'])
      // The same file again adds nothing.
      expect(await restore(next, archive)).toHaveLength(1)
    })

    it('a link that somebody stopped leaves the list by itself', async () => {
      await old.publisher.stop(TRIP)
      await next.publisher.resumeAll()
      expect(await next.shares.findOtherLinks()).toEqual([])
    })

    it('"Delete all trips" stops the link too, or names it', async () => {
      next.store.online = false
      const asked: (readonly string[] | null)[] = []
      const ask = (open: readonly string[] | null) => {
        asked.push(open)
        return false
      }
      const erase = () => Promise.resolve()
      expect(await next.publisher.deleteAll(ask, erase)).toBe(false)
      expect(asked).toEqual([expect.arrayContaining([TRIP, id])])
      next.store.online = true
      expect(await next.publisher.deleteAll(ask, erase)).toBe(true)
      expect(asked).toHaveLength(1)
      expect(states()).toEqual(['stopped', 'stopped'])
    })

    it('goes with the next backup to a new device', async () => {
      const third = await newDevice(server, SESSION)
      const [other] = await restore(third, await next.backup.create())
      expect(other).toMatchObject({ tripName: 'Portugal Sample' })
      await third.publisher.endOtherLink(other.id)
      expect(states()).toEqual(['stopped', 'live'])
    })

    it('the planner can let the link stay open', async () => {
      await next.publisher.leaveOtherLink(id)
      expect(await next.shares.findOtherLinks()).toEqual([])
      expect(states()).toEqual(['live', 'live'])
      await next.publisher.leaveOtherLink(TRIP)
      expect(await secretOn(next)).toBeDefined()
    })

    it('a tap in an old window leaves a link that the trip uses now', async () => {
      // Another window stops the own link and restores the same file.
      await next.publisher.stop(TRIP)
      expect(await restore(next, archive)).toEqual([])
      expect(await secretOn(next)).toBe(await secretOn(old))

      expect(await next.publisher.endOtherLink(id)).toEqual({
        kind: 'replaced',
      })
      expect(states()).toEqual(['live', 'stopped'])
    })

    it('a restore does not open a link again that waits for its stop', async () => {
      next.store.online = false
      await next.publisher.endOtherLink(id)
      await next.publisher.stop(TRIP)
      next.store.online = true
      await next.publisher.resume(TRIP)
      expect(await restore(next, archive)).toMatchObject([{ isStopping: true }])
      expect(await statusOn(next)).toBe('stopped')
      await next.publisher.resumeAll()
      expect(states()).toEqual(['stopped', 'stopped'])
      expect(await next.shares.findOtherLinks()).toEqual([])
    })

    it('the stop waits for the sign-in of the right planner', async () => {
      next.sessions.save({ ...SESSION, plannerId: 'other', email: 'o@b.test' })
      expect(await next.publisher.endOtherLink(id)).toEqual({
        kind: 'other-planner',
        email: SESSION.email,
      })
      expect(states()).toEqual(['live', 'live'])
      next.sessions.save(SESSION)
      expect(await next.publisher.endOtherLink(id)).toEqual({ kind: 'stopped' })
    })
  })

  it('does not take the place of a link that still waits for its stop', async () => {
    await publish(old)
    await publish(next)
    next.store.online = false
    await next.publisher.stop(TRIP)
    const mine = await secretOn(next)
    expect(await restore(next, await old.backup.create())).toHaveLength(1)
    expect(await secretOn(next)).toBe(mine)
  })
})
