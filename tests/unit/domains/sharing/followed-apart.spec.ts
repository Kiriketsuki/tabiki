import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import type { FullTrip } from '@/domains/trip/models/persisted'
import { FollowedTripRepository } from '@/domains/sharing/repositories/FollowedTripRepository'
import { keepFollowing } from '@/domains/sharing/keep-following'
import { OpenService } from '@/domains/sharing/services/open-service'
import {
  createLinkSecret,
  deriveShareKeys,
  lockShare,
} from '@/domains/sharing/services/share-lock'
import { buildSharedCopy } from '@/domains/sharing/services/shared-copy'
import { serializeFolder } from '@/lib/trkip-format'
import { device, sampleDevice } from '@test/helpers/backup-device'
import { FakeShareStore, ShareServer } from '@test/helpers/share-server'

// One phone follows two trips. Whatever happens to the first one, a stop of the
// second one must still take that trip off the phone.

const NOTHING = { bookingCodes: false, costs: false, notes: false }

describe('two followed trips', () => {
  let server: ShareServer
  let trip: FullTrip
  let phone: Awaited<ReturnType<typeof device>>
  let followed: FollowedTripRepository
  let service: OpenService
  let first: string
  let second: string
  let stopFollowing = () => {}

  const publish = async (
    secret: string,
    version: number,
    change = (text: string) => text,
  ) => {
    const keys = await deriveShareKeys(secret)
    const files = serializeFolder(buildSharedCopy(trip, NOTHING))
    files.set('trip.trkip', change(files.get('trip.trkip')!))
    const body = await lockShare(files, keys, version)
    server.shares.set(keys.shareId, { version, state: 'live', body })
    return keys.shareId
  }
  const opened = async (secret: string): Promise<string> => {
    const result = await service.open(secret)
    if (result.kind !== 'opened') throw new Error(result.problem)
    return result.tripId
  }

  beforeEach(async () => {
    setActivePinia(createPinia())
    vi.stubGlobal('localStorage', {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    server = new ShareServer()
    const planner = await sampleDevice()
    const trips = new TripRepository(planner.db)
    trip = (await trips.findWithEverything('portugal-sample'))!
    phone = await device()
    followed = new FollowedTripRepository(phone.db)
    service = new OpenService({ followed, store: new FakeShareStore(server) })
    first = createLinkSecret()
    second = createLinkSecret()
    await publish(first, 1)
    await opened(first)
    const shareId = await publish(second, 1)
    await opened(second)
    server.shares.set(shareId, { version: 2, state: 'stopped' })
  })
  afterEach(() => {
    stopFollowing()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const expectOnlyFirst = async () => {
    const { shareId } = await deriveShareKeys(first)
    stopFollowing = keepFollowing(service)
    await vi.waitFor(async () => {
      const ids = (await followed.findAll()).map(({ tripId }) => tripId)
      expect(ids).toEqual([`shared-${shareId}`])
    })
    const trips = await phone.db.execute('SELECT id, name FROM trips')
    expect(trips).toEqual([{ id: `shared-${shareId}`, name: trip.trip.name }])
  }

  it('part ways when the update of the first one breaks a rule', async () => {
    // One booking names one stop twice. No check of the file sees that.
    const twice = (text: string) => {
      const list = /^( +)item_ids:\n( +- .*\n)/m
      expect(text).toMatch(list)
      return text.replace(list, '$1item_ids:\n$2$2')
    }
    await publish(first, 2, twice)
    await expectOnlyFirst()
    expect(await service.check((await followed.findAll())[0].tripId)).toEqual({
      kind: 'kept',
      problem: 'not-saved',
    })
  })

  it('part ways when the phone is too full for the first one', async () => {
    await publish(first, 2)
    const full = new DOMException('No space', 'QuotaExceededError')
    vi.spyOn(followed, 'replace').mockRejectedValue(full)
    await expectOnlyFirst()
    expect(await service.check((await followed.findAll())[0].tripId)).toEqual({
      kind: 'kept',
      problem: 'phone-full',
    })
  })

  it('part ways when the check of the first one fails in any other way', async () => {
    const { shareId } = await deriveShareKeys(first)
    const check = service.check.bind(service)
    vi.spyOn(service, 'check').mockImplementation((id) =>
      id === `shared-${shareId}`
        ? Promise.reject(new Error('Unexpected'))
        : check(id),
    )
    await expectOnlyFirst()
  })

  it('shows no place in the ocean for a stop or a pin at 0, 0', async () => {
    const secret = createLinkSecret()
    const nowhere = { lat: 0, lng: 0 }
    const [stop, ...others] = trip.items
    const location = { ...stop.location!, ...nowhere }
    const [pin] = trip.pins!
    const own = trip
    trip = {
      ...own,
      items: [{ ...stop, location }, ...others],
      pins: [
        pin,
        { ...pin, id: 'nowhere', location: { ...pin.location, ...nowhere } },
      ],
    }
    await publish(secret, 1)
    const id = await opened(secret)
    const copy = (await new TripRepository(phone.db).findWithEverything(id))!
    expect(copy.pins).toHaveLength(1)
    const places = [...copy.items, ...copy.pins!].map((row) => row.location)
    expect(places.filter((place) => place?.lat === 0)).toEqual([])
    const kept = copy.items.find((item) => item.id.endsWith(stop.id))!
    expect(kept.location?.name).toBe(stop.location!.name)
    expect(kept.location?.lat).toBeUndefined()
  })

  it('opens a trip that has a pin with no place', async () => {
    const secret = createLinkSecret()
    // The file is broken here, and only this pin should stay out.
    const noPlace = (text: string) => {
      const place = /^( +)location:\n(?:\1 +.*\n)+/m
      const map = text.indexOf('\nmap:')
      expect(text.slice(map)).toMatch(place)
      return text.slice(0, map) + text.slice(map).replace(place, '')
    }
    await publish(secret, 1, noPlace)
    const id = await opened(secret)
    const copy = (await new TripRepository(phone.db).findWithEverything(id))!
    expect(copy.pins).toHaveLength(trip.pins!.length - 1)
    expect(copy.items).toHaveLength(trip.items.length)
  })

  it('opens a trip that names one tag twice', async () => {
    const secret = createLinkSecret()
    await publish(secret, 1, (text) =>
      text.replace(/^type: trip$/m, 'type: trip\ntags: [sun, sun, sea]'),
    )
    const id = await opened(secret)
    const { tags } = (await new TripRepository(phone.db).findWithEverything(
      id,
    ))!
    expect(tags).toEqual(['sea', 'sun'])
  })
})
