// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { ExportService } from '@/domains/trip-data/services/export-service'
import { changeBackup } from '@test/helpers/backup-device'
import type { BackupLink } from '@/domains/trip-data/adapters/backup-links'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import {
  OTHER_TRIP,
  saveFullSampleTrip,
  TRIP,
} from '@test/helpers/full-sample-trip'
import { newDevice, SESSION, type Device } from '@test/helpers/planner-device'
import { ShareServer } from '@test/helpers/share-server'

describe('The links of the planner in a backup', () => {
  let server: ShareServer
  let old: Device

  beforeEach(async () => {
    server = new ShareServer()
    old = await newDevice(server, SESSION)
    await saveFullSampleTrip(old.db)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const publish = async (device: Device) =>
    expect(await device.publisher.publish(TRIP)).toEqual({ kind: 'published' })
  /** Restores on an empty device and signs in, as after a move. */
  async function move(from = old) {
    const archive = await from.backup.create()
    const next = await newDevice(server, null)
    await next.backup.restore(archive, () => true)
    next.sessions.save(SESSION)
    return { ...next, archive }
  }
  const textOf = (archive: Uint8Array) =>
    Object.values(unzipSync(archive))
      .map((bytes) => strFromU8(bytes, true))
      .join('\n')

  it('publish the next version of the same link after a move', async () => {
    await publish(old)
    const link = (await old.shares.find(TRIP))?.linkSecret
    const next = await move()

    expect(await next.shares.find(TRIP)).toMatchObject({
      linkSecret: link,
      version: 1,
      queued: null,
      pending: null,
    })
    await next.rename('New name')
    await publish(next)
    expect(server.shares.size).toBe(1)
    expect([...server.shares.values()][0]).toMatchObject({ version: 2 })
    expect(await next.publisher.stop(TRIP)).toEqual({ kind: 'stopped' })
    expect([...server.shares.values()][0]).toMatchObject({ state: 'stopped' })
  })

  it('looks published and without a change after a move', async () => {
    await publish(old)
    const next = await move()
    // The phone asks the server first, because the backup can be old.
    await next.publisher.look(TRIP)
    const share = await next.shares.find(TRIP)
    const trip = await new TripRepository(next.db).findWithEverything(TRIP)
    if (!share || !trip) throw new Error('The trip or its link is gone.')
    expect(await next.publisher.hasChanges(trip, share)).toBe(false)
  })

  it('protects the link from another planner', async () => {
    await publish(old)
    const next = await move()
    next.sessions.save({ ...SESSION, plannerId: 'other', email: 'o@b.example' })
    expect(await next.publisher.publish(TRIP)).toEqual({
      kind: 'other-planner',
      email: SESSION.email,
    })
  })

  it('leaves out a link that the old phone never sent', async () => {
    await publish(old)
    const archive = await changeBackup<BackupLink[]>(
      await old.backup.create(),
      'links.json',
      (links) => {
        links[0] = { ...links[0], version: 0, serverMark: null, sent: [] }
      },
    )
    const next = await newDevice(server, SESSION)
    await next.backup.restore(archive, () => true)
    expect((await next.shares.findAll()).length).toBe(0)
    await publish(next)
    const link = await next.shares.find(TRIP)
    expect(textOf(archive).includes(link!.linkSecret)).toBe(false)
  })

  it.each([true, false])(
    'keeps each link with its own trip (old link here: %s)',
    async (hasLink) => {
      await publish(old)
      await new TripRepository(old.db).delete(OTHER_TRIP)
      const original = await old.backup.create()
      const next = await newDevice(server, SESSION)
      await saveFullSampleTrip(next.db)
      if (hasLink) await next.backup.restore(original, () => true)
      else await new TripRepository(next.db).delete(TRIP)
      const archive = await changeBackup<BackupLink[]>(
        original,
        'links.json',
        (links) => {
          links[0] = { ...links[0], tripId: OTHER_TRIP }
        },
      )
      await next.backup.restore(archive, () => true)
      if (hasLink) {
        expect((await next.shares.find(OTHER_TRIP)) === null).toBe(true)
        expect((await next.shares.findAll()).length).toBe(1)
      } else {
        expect(await next.publisher.publish(OTHER_TRIP)).toEqual({
          kind: 'newer',
        })
      }
      expect(server.writes).toHaveLength(1)
    },
  )

  it('can stop the old link and publish on a new one', async () => {
    old.store.faults = ['lost answer', 'no signal']
    await old.publisher.publish(TRIP)
    expect(await old.shares.find(TRIP)).toMatchObject({ version: 0 })
    expect(server.shares.size).toBe(1)

    const next = await move()
    const [other] = await next.shares.findOtherLinks()
    expect(other).toMatchObject({ tripName: 'Portugal Sample' })
    await publish(next)
    const link = await next.shares.find(TRIP)
    expect(textOf(next.archive).includes(link!.linkSecret)).toBe(false)
    expect([...server.shares.values()][0]).toEqual(server.writes[0])
    expect(await next.publisher.endOtherLink(other.id)).toEqual({
      kind: 'stopped',
    })
    expect([...server.shares.values()].map(({ state }) => state)).toEqual([
      'stopped',
      'live',
    ])
  })

  it('ends the link of a deleted trip after a move', async () => {
    await publish(old)
    old.store.online = false
    await new TripRepository(old.db).delete(TRIP)
    await old.publisher.endLinkOf(TRIP)

    const next = await move()
    expect(await next.shares.find(TRIP)).toMatchObject({ stop: 'waiting' })
    await next.publisher.resumeAll()
    expect([...server.shares.values()][0]).toMatchObject({ state: 'stopped' })
  })

  it('leaves out the link of a trip that the backup skips', async () => {
    await publish(old)
    const read = TripRepository.prototype.findWithEverything
    vi.spyOn(TripRepository.prototype, 'findWithEverything').mockImplementation(
      function (this: TripRepository, id) {
        if (id === TRIP) return Promise.reject(new Error('damaged'))
        return read.call(this, id)
      },
    )
    const skippedTrips: string[] = []
    const archive = await old.backup.create(undefined, (name) =>
      skippedTrips.push(name),
    )
    expect(skippedTrips).toHaveLength(1)
    expect(Object.keys(unzipSync(archive))).not.toContain('links.json')
  })

  it('leaves out a link that nobody used, and gives way to a used one', async () => {
    const switches = { bookingCodes: true, costs: false, notes: false }
    await old.publisher.saveSwitches(OTHER_TRIP, switches)
    await publish(old)
    const archive = await old.backup.create()
    const links = JSON.parse(strFromU8(unzipSync(archive)['links.json']))
    expect(links).toMatchObject([{ tripId: TRIP }])

    // The planner looked at the switches at the new address before the restore.
    const next = await newDevice(server, null)
    await saveFullSampleTrip(next.db)
    await next.publisher.saveSwitches(TRIP, switches)
    await next.backup.restore(archive, () => false)
    expect((await next.shares.find(TRIP))?.linkSecret).toBe(links[0].linkSecret)
  })

  it('never replaces a link that the device uses, and names the trip', async () => {
    await publish(old)
    const archive = await old.backup.create()
    const next = await newDevice(server, SESSION)
    await saveFullSampleTrip(next.db)
    await publish(next)
    const before = await next.shares.find(TRIP)

    await next.backup.restore(archive, () => true)
    expect(await next.shares.findOtherLinks()).toHaveLength(1)
    expect((await next.shares.find(TRIP))?.linkSecret).toBe(before?.linkSecret)
  })

  it('holds the planner, and never the sign-in or a waiting publish', async () => {
    await publish(old)
    old.store.online = false
    await old.rename('Waits for a signal')
    await old.publisher.publish(TRIP)
    expect((await old.shares.find(TRIP))?.queued).not.toBeNull()

    const { archive, ...next } = await move()
    expect(textOf(archive)).toContain(SESSION.email)
    expect(textOf(archive)).not.toContain(SESSION.refreshToken)
    expect((await next.shares.find(TRIP))?.queued).toBeNull()
  })

  it('never goes into a trip file that a person gives away', async () => {
    await publish(old)
    const secret = (await old.shares.find(TRIP))?.linkSecret ?? ''
    const trips = new TripRepository(old.db)
    const { files } = await new ExportService((id) =>
      trips.findWithEverything(id),
    ).exportTrip(TRIP)
    const given = [...files].flat().join('\n')
    expect(given).toContain('trip.trkip')
    expect(given).not.toContain(secret)
    expect(given).not.toContain(SESSION.email)

    // The backup also has a readable copy of each trip, and people copy that too.
    const inBackup = unzipSync(await old.backup.create())
    for (const [name, bytes] of Object.entries(inBackup)) {
      if (name !== 'links.json') {
        expect(strFromU8(bytes, true), name).not.toContain(secret)
        expect(strFromU8(bytes, true), name).not.toContain(SESSION.email)
      }
    }
  })

  it('never goes into the backup of one trip before its deletion', async () => {
    await publish(old)
    const link = await old.shares.find(TRIP)
    const files = unzipSync(await old.backup.createForTrip(TRIP))
    const all = Object.values(files).map((file) => strFromU8(file))
    expect(Object.keys(files)).not.toContain('links.json')
    expect(link?.linkSecret).toBeTruthy()
    expect(link?.planner?.email).toBeTruthy()
    expect(all.join()).not.toContain(link?.linkSecret)
    expect(all.join()).not.toContain(link?.planner?.email)
  })

  it('restores a backup of an older version, which has no links', async () => {
    const files = unzipSync(await old.backup.create())
    const manifest = JSON.parse(strFromU8(files['manifest.json']))
    delete manifest.checksums['links.json']
    delete files['links.json']
    files['manifest.json'] = strToU8(JSON.stringify(manifest))

    const next = await newDevice(server, null)
    expect(await next.backup.restore(zipSync(files), () => true)).toBe(2)
    expect(await next.shares.findAll()).toEqual([])
  })
})
