// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { shareStatusOf } from '@/domains/sharing/services/share-status'
import type { OtherLink } from '@/domains/trip-data/services/backup-service'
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
  async function restore(
    device: Device,
    archive: Uint8Array,
    isReplaced = false,
  ): Promise<OtherLink[]> {
    const others: OtherLink[] = []
    await device.backup.restore(
      archive,
      () => isReplaced,
      undefined,
      (other) => others.push(other),
    )
    return others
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

  it('a kept trip asks too when the old device never saw the answer', async () => {
    old.store.faults = ['lost answer', 'no signal']
    await old.publisher.publish(TRIP)
    expect(server.writes).toHaveLength(1)
    await next.rename('My own trip')
    await restore(next, await old.backup.create())
    expect(await next.publisher.publish(TRIP)).toEqual({ kind: 'newer' })
    expect(server.writes).toHaveLength(1)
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
    let other: OtherLink

    beforeEach(async () => {
      await publish(old)
      await publish(next)
      const others = await restore(next, await old.backup.create())
      expect(others).toMatchObject([{ tripName: 'Portugal Sample' }])
      other = others[0]
    })

    it('the planner can stop the link of the backup, and the own link stays', async () => {
      expect(await next.publisher.endOtherLink(other.link)).toEqual({
        kind: 'stopped',
      })
      expect(states()).toEqual(['stopped', 'live'])
      expect(await next.shares.findAll()).toHaveLength(1)
      expect(await statusOn(next)).toBe('published')
    })

    it('the stop waits for the signal, and a second tap adds nothing', async () => {
      next.store.online = false
      expect(await next.publisher.endOtherLink(other.link)).toMatchObject({
        kind: 'waiting',
      })
      await next.publisher.endOtherLink(other.link)
      expect(await next.shares.findAll()).toHaveLength(2)
      next.store.online = true
      await next.publisher.resumeAll()
      expect(states()).toEqual(['stopped', 'live'])
      expect(await next.shares.findAll()).toHaveLength(1)
    })

    it('the stop waits for the sign-in of the right planner', async () => {
      next.sessions.save({ ...SESSION, plannerId: 'other', email: 'o@b.test' })
      expect(await next.publisher.endOtherLink(other.link)).toEqual({
        kind: 'other-planner',
        email: SESSION.email,
      })
      expect(states()).toEqual(['live', 'live'])
      next.sessions.save(SESSION)
      await next.publisher.resumeAll()
      expect(states()).toEqual(['stopped', 'live'])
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
