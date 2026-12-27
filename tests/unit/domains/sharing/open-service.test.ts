// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { FollowedTripRepository } from '@/domains/sharing/repositories/FollowedTripRepository'
import { OpenService } from '@/domains/sharing/services/open-service'
import { serializeFolder } from '@/lib/trkip-format'
import { buildSharedCopy } from '@/domains/sharing/services/shared-copy'
import {
  createLinkSecret,
  deriveShareKeys,
  lockShare,
} from '@/domains/sharing/services/share-lock'
import type { FullTrip } from '@/domains/trip/models/persisted'
import { device, sampleDevice } from '@test/helpers/backup-device'
import { FakeShareStore, ShareServer } from '@test/helpers/share-server'

const ALL = { bookingCodes: true, costs: true, notes: true }
const PUBLISHED = '2027-05-10T06:05:00.000Z'

type Device = Awaited<ReturnType<typeof device>>

function viewerOn({ db, sql }: Device, server: ShareServer) {
  const store = new FakeShareStore(server)
  const followed = new FollowedTripRepository(db)
  const trips = new TripRepository(db)
  const service = new OpenService({ followed, store })
  const read = (id: string) => trips.findWithEverything(id)
  return { db, sql, store, followed, trips, service, read }
}

describe('OpenService', () => {
  let server: ShareServer
  let planner: Device
  let trip: FullTrip
  let secret: string
  let viewer: ReturnType<typeof viewerOn>

  const publish = async (
    version: number,
    change: Partial<FullTrip> = {},
    extra: [string, string][] = [
      ['share.json', JSON.stringify({ published_at: PUBLISHED })],
    ],
  ) => {
    const keys = await deriveShareKeys(secret)
    const files = serializeFolder(buildSharedCopy({ ...trip, ...change }, ALL))
    const body = await lockShare(new Map([...files, ...extra]), keys, version)
    server.shares.set(keys.shareId, { version, state: 'live', body })
    return keys.shareId
  }
  const named = (name: string) => ({ trip: { ...trip.trip, name } })
  const openedId = async (): Promise<string> => {
    const result = await viewer.service.open(secret)
    if (result.kind !== 'opened') throw new Error(result.problem)
    return result.tripId
  }

  beforeEach(async () => {
    server = new ShareServer()
    planner = await sampleDevice()
    trip = (await new TripRepository(planner.db).findWithEverything(
      'portugal-sample',
    ))!
    secret = createLinkSecret()
    viewer = viewerOn(await device(), server)
  })

  it('opens the trip with all its parts and their links', async () => {
    const shareId = await publish(1)
    const id = await openedId()
    expect(id).toBe(`shared-${shareId}`)

    const copy = (await viewer.read(id))!
    expect(copy.trip.name).toBe('Portugal Sample')
    expect(copy.days).toHaveLength(7)
    expect(copy.items).toHaveLength(trip.items.length)
    expect(copy.bookings).toHaveLength(3)
    expect(copy.budget_plan?.total_amount).toBe(2500)
    const stops = new Set(copy.items.map((item) => item.id))
    expect(copy.booking_links).toHaveLength(trip.booking_links!.length)
    expect(copy.booking_links!.every((l) => stops.has(l.item_id))).toBe(true)
    const firstDay = copy.days.find((day) => day.day_number === 1)!
    expect(copy.pins![0].day_id).toBe(firstDay.id)
    expect(await viewer.followed.find(id)).toMatchObject({
      version: 1,
      linkSecret: secret,
      publishedAt: PUBLISHED,
    })
  })

  it('opens on the phone of the planner next to the own trip', async () => {
    await publish(1, named('From the link'))
    const own = viewerOn(planner, server)
    const result = await own.service.open(secret)
    expect(result.kind).toBe('opened')
    expect((await own.trips.findAll()).map(({ name }) => name).sort()).toEqual([
      'From the link',
      'Portugal Sample',
      'Portugal Sample',
    ])
    expect(await own.read('portugal-sample')).toEqual(trip)
  })

  it('takes a new version and never goes back to an old one', async () => {
    await publish(1)
    const id = await openedId()
    await publish(3, named('Version 3'))
    await openedId()
    expect((await viewer.read(id))!.trip.name).toBe('Version 3')
    await publish(2, named('Version 2'))
    await openedId()
    expect((await viewer.read(id))!.trip.name).toBe('Version 3')
    expect(await viewer.trips.findAll()).toHaveLength(1)
  })

  it('opens the saved copy with no signal', async () => {
    await publish(1)
    const id = await openedId()
    viewer.store.online = false
    expect(await viewer.service.open(secret)).toEqual({
      kind: 'opened',
      tripId: id,
    })
  })

  it('deletes the saved copy only after a stop', async () => {
    const shareId = await publish(1)
    const id = await openedId()
    server.shares.delete(shareId)
    expect((await viewer.service.open(secret)).kind).toBe('opened')

    server.shares.set(shareId, { version: 2, state: 'stopped' })
    expect(await viewer.service.open(secret)).toEqual({
      kind: 'problem',
      problem: 'stopped',
    })
    expect(await viewer.read(id)).toBeNull()
    expect(await viewer.followed.find(id)).toBeNull()
    for (const table of ['days', 'items', 'bookings', 'pins']) {
      expect(viewer.sql.prepare(`SELECT * FROM ${table}`).all()).toEqual([])
    }
  })

  describe('explains', () => {
    const problemOf = async (link = secret) => {
      const result = await viewer.service.open(link)
      return result.kind === 'problem' ? result.problem : result.kind
    }

    it('a cut link', async () => {
      await publish(1)
      expect(await problemOf(secret.slice(0, 30))).toBe('incomplete-link')
      expect(await problemOf('')).toBe('incomplete-link')
    })

    it('a link to nothing', async () => {
      expect(await problemOf()).toBe('not-online')
    })

    it('a missing signal and a busy server', async () => {
      viewer.store.faults = ['no signal', 'unavailable']
      expect(await problemOf()).toBe('offline')
      expect(await problemOf()).toBe('unavailable')
    })

    it('bytes that this app cannot read', async () => {
      const shareId = await publish(1)
      const share = server.shares.get(shareId)!
      if (share.state !== 'live') throw new Error('Not live')
      const withByte = (index: number, value: number) =>
        share.body.map((byte, i) => (i === index ? value : byte))
      server.shares.set(shareId, { ...share, body: withByte(0, 9) })
      expect(await problemOf()).toBe('newer-format')
      server.shares.set(shareId, { ...share, body: withByte(40, 0) })
      expect(await problemOf()).toBe('damaged')
    })

    it('a locked text that is no trip', async () => {
      const keys = await deriveShareKeys(secret)
      const body = await lockShare(new Map([['trip.trkip', 'x']]), keys, 1)
      server.shares.set(keys.shareId, { version: 1, state: 'live', body })
      expect(await problemOf()).toBe('damaged')
      expect(await viewer.trips.findAll()).toEqual([])
    })
  })

  describe('the lock', () => {
    // Work that the app does by itself, or that belongs to no trip.
    const FREE = ['routes', 'shares', 'followed_trips', 'exchange_rate_cache']

    const tablesOf = ({ sql }: Device): string[] =>
      sql
        .prepare(
          `SELECT name FROM sqlite_master WHERE type = 'table'
           AND name NOT LIKE 'sqlite_%' AND name NOT GLOB '_*'`,
        )
        .all()
        .map((row) => String(row['name']))
        .filter((name) => !FREE.includes(name))

    let phone: Device
    beforeEach(async () => {
      await publish(1)
      phone = await device()
      viewer = viewerOn(phone, server)
      const id = await openedId()
      // The parts that a shared copy never has get a row while the trip is open.
      phone.sql.exec(`
        UPDATE followed_trips SET is_open = 1;
        INSERT INTO trip_tags VALUES ('${id}', 'tag');
        INSERT INTO booking_attachments SELECT 'file', id, 'document', 'a', 'b', 'c', NULL, 1, '' FROM bookings LIMIT 1;
        INSERT INTO booking_budget_overrides SELECT id, 1, 'misc', '' FROM bookings LIMIT 1;
        INSERT INTO plan_snapshots SELECT ${phone.sql
          .prepare('PRAGMA table_info(plan_snapshots)')
          .all()
          .map(({ name }) =>
            name === 'trip_id' ? `'${id}'` : name === 'kind' ? `'undo'` : `''`,
          )
          .join()};
        UPDATE followed_trips SET is_open = 0;
      `)
    })

    it('refuses each change in each table of the schema', () => {
      const tables = tablesOf(phone)
      expect(tables.length).toBeGreaterThanOrEqual(13)
      for (const table of tables) {
        const [row] = phone.sql.prepare(`SELECT * FROM ${table}`).all()
        expect(row, `${table} needs a row for this test`).toBeDefined()
        const columns = Object.keys(row)
        const column = columns.at(-1)!
        for (const statement of [
          `UPDATE ${table} SET ${column} = ${column}`,
          `UPDATE OR IGNORE ${table} SET ${column} = ${column}`,
          `DELETE FROM ${table}`,
          `INSERT INTO ${table} SELECT * FROM ${table}`,
          `INSERT OR IGNORE INTO ${table} SELECT * FROM ${table}`,
          `INSERT OR REPLACE INTO ${table} SELECT * FROM ${table}`,
        ]) {
          expect(() => phone.sql.exec(statement), statement).toThrow(
            'This trip is read-only',
          )
        }
      }
    })

    it('refuses to move a stop into the trip or out of it', async () => {
      const own = await sampleDevice()
      const both = viewerOn(own, server)
      const opened = await both.service.open(secret)
      if (opened.kind !== 'opened') throw new Error('Not opened')
      const move = (from: string, to: string) =>
        own.sql
          .exec(`UPDATE items SET day_id = (SELECT id FROM days WHERE trip_id = '${to}' LIMIT 1)
          WHERE day_id = (SELECT id FROM days WHERE trip_id = '${from}' AND day_number = 1)`)
      expect(() => move(opened.tripId, 'portugal-sample')).toThrow('read-only')
      expect(() => move('portugal-sample', opened.tripId)).toThrow('read-only')
      // The planner still changes the own trip.
      own.sql.exec(
        `UPDATE trips SET name = 'Mine' WHERE id = 'portugal-sample'`,
      )
      expect((await both.read('portugal-sample'))!.trip.name).toBe('Mine')
    })

    it('stays closed when an update fails halfway', async () => {
      const id = `shared-${(await deriveShareKeys(secret)).shareId}`
      const before = await viewer.read(id)
      const broken = { ...before!, items: [before!.items[0], before!.items[0]] }
      await expect(
        viewer.followed.replace(
          (await viewer.followed.find(id))!,
          broken as never,
        ),
      ).rejects.toThrow()
      expect(await viewer.read(id)).toEqual(before)
      expect(() => phone.sql.exec(`UPDATE trips SET name = 'x'`)).toThrow(
        'read-only',
      )
    })
  })
})
