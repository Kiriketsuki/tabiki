import { beforeEach, describe, expect, it, vi } from 'vitest'
import { savedWalks, saveWalks } from '@/domains/route/services/saved-walks'
import { loadWalks, waysOf } from '@/domains/today/load-walks'
import { forgetTripMap } from '@/domains/map/services/saved-map'
import { stubLocalStorage } from '@test/helpers/fake-local-storage'
import { changeItem, sampleTrip } from '@test/helpers/sample-trip'

const ZONE = 'Europe/Lisbon'
const TRIP = 'portugal-sample'
const trip = sampleTrip()
const ways = waysOf(trip, ZONE)
const never = new AbortController().signal
const SERVER = 'https://routes.example/route'
const dates = trip.days.map(({ date }) => date)

/** A made-up answer: 1.05 km in 14.7 minutes. */
const answer = (summary: unknown = { time: 880, length: 1.05 }, status = 200) =>
  new Response(JSON.stringify({ trip: { summary } }), { status })
const server = (give = () => answer()) =>
  vi.fn<typeof fetch>(() => Promise.resolve(give()))
const load = (fetchImpl: typeof fetch, more = {}) =>
  loadWalks(TRIP, trip, ZONE, dates, never, {
    server: SERVER,
    fetchImpl,
    pause: () => Promise.resolve(),
    ...more,
  })

describe('loadWalks', () => {
  beforeEach(stubLocalStorage)

  it('sends nothing in a build without the address of a server', async () => {
    const fetchImpl = server()
    await loadWalks(TRIP, trip, ZONE, dates, never, { fetchImpl })
    expect(import.meta.env.VITE_WALK_SERVER).toBeUndefined()
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('asks only for the ways of the given dates', async () => {
    const day = ['2027-05-11']
    const fetchImpl = server()
    await loadWalks(TRIP, trip, ZONE, day, never, {
      server: SERVER,
      fetchImpl,
      pause: () => Promise.resolve(),
    })
    expect(waysOf(trip, ZONE, day).length).toBeLessThan(ways.length)
    expect(fetchImpl).toHaveBeenCalledTimes(waysOf(trip, ZONE, day).length)
  })

  it('finds each short way once, and no way of more than 3 km', () => {
    expect(ways.length).toBeGreaterThan(5)
    expect(new Set(ways.map((way) => JSON.stringify(way))).size).toBe(
      ways.length,
    )
    // The flight lands 7 km from the hotel.
    const airport = trip.items[0].location
    expect(ways.some(({ from }) => from.lat === airport?.lat)).toBe(false)
  })

  it('sends two points and the name of the app, and nothing else', async () => {
    const fetchImpl = server()
    await load(fetchImpl)
    expect(fetchImpl).toHaveBeenCalledTimes(ways.length)
    const [input, init] = fetchImpl.mock.calls[0]
    const url = new URL(input as string)
    expect(url.host).toBe('routes.example')
    expect(init?.referrerPolicy).toBe('strict-origin')
    expect(JSON.parse(url.searchParams.get('json') ?? '')).toEqual({
      locations: [
        { lat: ways[0].from.lat, lon: ways[0].from.lng },
        { lat: ways[0].to.lat, lon: ways[0].to.lng },
      ],
      costing: 'pedestrian',
      costing_options: { pedestrian: { walking_speed: 4.3 } },
      units: 'kilometers',
      directions_type: 'none',
    })
    expect(init?.headers).toEqual({ 'X-Client-Id': 'tabiki.tetsuhiro.dev' })
  })

  it('waits between two requests and asks for each way only once', async () => {
    const pause = vi.fn(() => Promise.resolve())
    await load(server(), { pause })
    expect(pause).toHaveBeenCalledTimes(ways.length - 1)
    const again = server()
    await load(again)
    expect(again).not.toHaveBeenCalled()
  })

  it('asks again only for the place that moved', async () => {
    await load(server())
    const [first] = ways
    const moved = trip.items.find(
      ({ location }) => location?.lat === first.to.lat,
    )
    const changed = changeItem(trip, moved?.id ?? '', {
      location: { name: 'Moved', lat: first.to.lat + 0.001, lng: first.to.lng },
    })
    const known = new Set(ways.map((way) => JSON.stringify(way)))
    const fresh = waysOf(changed, ZONE).filter(
      (way) => !known.has(JSON.stringify(way)),
    )
    const again = server()
    await loadWalks(TRIP, changed, ZONE, dates, never, {
      server: SERVER,
      fetchImpl: again,
      pause: () => Promise.resolve(),
    })
    expect(again).toHaveBeenCalledTimes(fresh.length)
  })

  it('stops at a busy server and keeps the ways that it has', async () => {
    let count = 0
    const fetchImpl = server(() => answer(undefined, ++count > 2 ? 429 : 200))
    await load(fetchImpl)
    expect(fetchImpl).toHaveBeenCalledTimes(3)
    expect(savedWalks(TRIP)).toHaveLength(2)
  })

  it.each([
    ['no way between the points', () => answer(undefined, 400)],
    ['an answer without a time', () => answer({ length: 1 })],
    ['a time of zero', () => answer({ time: 0, length: 1 })],
    ['a speed that no person walks', () => answer({ time: 60, length: 1 })],
  ])('keeps no time for %s', async (_, give) => {
    await load(server(give))
    expect(savedWalks(TRIP).every(({ seconds }) => seconds === 0)).toBe(true)
  })

  it('goes away with the trip', async () => {
    saveWalks(TRIP, [{ ...ways[0], seconds: 880, meters: 1050 }])
    await forgetTripMap(TRIP)
    expect(savedWalks(TRIP)).toEqual([])
  })

  it('reads nothing from a broken store', () => {
    localStorage.setItem('tabiki:walks:' + TRIP, '{"a":')
    expect(savedWalks(TRIP)).toEqual([])
    localStorage.setItem('tabiki:walks:' + TRIP, '[{"from":1}, null]')
    expect(savedWalks(TRIP)).toEqual([])
  })
})
