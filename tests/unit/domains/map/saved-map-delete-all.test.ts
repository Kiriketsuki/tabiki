import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { selectArea } from '@/domains/map/services/saved-area'

vi.mock('@/shared/db/persistent-storage', () => ({
  areTripsKept: () => Promise.resolve(true),
  askToKeepTrips: () => Promise.resolve(true),
}))

const trip = 'sample'
const list = 'tabiki:saved-map:' + trip
const whole = selectArea([], [{ lat: 38.7742, lng: -9.1342 }])
const area = { ...whole, tiles: whole.tiles.slice(0, 2) }

/** "Delete all trips" lists the keys of localStorage, so they must be real ones. */
class Notes {
  getItem(key: string): string | null {
    return (this as unknown as Record<string, string>)[key] ?? null
  }
  setItem(key: string, value: string) {
    Object.assign(this, { [key]: value })
  }
  removeItem(key: string) {
    Reflect.deleteProperty(this, key)
  }
}

let stores: Map<string, Map<string, Response>>
/** The browser answers the questions about its caches one after the other. */
let queue: Promise<unknown>
function inTurn<T>(work: () => T): Promise<T> {
  const answer = queue.then(work)
  queue = answer.catch(() => undefined)
  return answer
}

beforeEach(() => {
  stores = new Map()
  queue = Promise.resolve()
  vi.stubGlobal('localStorage', new Notes())
  vi.stubGlobal('sessionStorage', { clear: () => undefined })
  vi.stubGlobal('navigator', { onLine: true })
  vi.stubGlobal('caches', {
    keys: () => inTurn(() => [...stores.keys()]),
    has: (name: string) => inTurn(() => stores.has(name)),
    delete: (name: string) => inTurn(() => stores.delete(name)),
    match: (key: string, { cacheName = '' }: MultiCacheQueryOptions) =>
      inTurn(() => stores.get(cacheName)?.get(key)?.clone()),
    open: (name: string) =>
      inTurn(() => {
        const entries = stores.get(name) ?? new Map<string, Response>()
        stores.set(name, entries)
        return {
          put: (key: string, response: Response) =>
            inTurn(() => void entries.set(key, response)),
        }
      }),
  })
})
afterEach(() => vi.unstubAllGlobals())

const request = (url: string, options: RequestInit) =>
  Promise.resolve(
    url.endsWith('/planet')
      ? new Response(
          JSON.stringify({
            tiles: [`${url}/20261220_080001_pt/{z}/{x}/{y}.pbf`],
          }),
        )
      : new Response(options.method === 'HEAD' ? null : 'abc', {
          headers: { 'Content-Length': '3' },
        }),
  )
async function moments(count: number) {
  for (let at = 0; at < count; at++) await Promise.resolve()
}

it.each(['before', 'after'])(
  'writes no lost list back when a look begins %s the start of "Delete all trips"',
  async (order) => {
    let repaired = 0
    for (let delay = 0; delay < 80; delay++) {
      // Each try is a new page, as after the restart that follows the delete.
      vi.resetModules()
      const maps = await import('@/domains/map/services/saved-map')
      const traces = await import('@/shared/db/delete-traces')
      await maps.saveMap(trip, area, { request })
      localStorage.removeItem(list)
      const erase = () => {
        traces.noteDelete()
        return traces.deleteTraces()
      }
      const look = () => maps.restoreMap(trip)
      const [first, second] = order === 'before' ? [look, erase] : [erase, look]
      const one = first()
      await moments(delay)
      if (localStorage.getItem(list)) repaired++
      await Promise.all([one, second()])
      expect(stores.size, `delay ${delay}`).toBe(0)
      expect(localStorage.getItem(list), `delay ${delay}`).toBeNull()
    }
    // The delays are long enough when the look alone wrote the list in some tries.
    if (order === 'before') expect(repaired).toBeGreaterThan(0)
  },
)
