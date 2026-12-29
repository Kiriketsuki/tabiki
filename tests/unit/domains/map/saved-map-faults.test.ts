import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { selectArea } from '@/domains/map/services/saved-area'
import {
  hasSavedMap,
  readTile,
  removeMap,
  restoreMap,
  savedMaps,
  saveMap,
  type SavedMap,
} from '@/domains/map/services/saved-map'

vi.mock('@/shared/db/persistent-storage', () => ({
  areTripsKept: () => Promise.resolve(true),
  askToKeepTrips: () => Promise.resolve(true),
}))

const trip = 'sample'
const key = 'tabiki:saved-map:' + trip
const version = '20261220_080001_pt'
// A few tiles are enough, because each step of the storage gets its own tries.
const whole = selectArea([], [{ lat: 38.7742, lng: -9.1342 }])
const area = { ...whole, tiles: whole.tiles.slice(0, 2) }

type Fault = 'fails' | 'ends the app'
let stores: Map<string, Map<string, string>>
let notes: Map<string, string>
let steps = 0
/** What goes wrong, by the number of the step. */
let plan: ReadonlyMap<number, Fault> = new Map()
/** Another part of the app deletes the map just before this step. */
let deleteAt = 0
let hasEnded = false
let onEnd = () => {}

/** Each step of the storage goes through here. After the end of the app, nothing runs. */
async function step<T>(work: () => T): Promise<T> {
  if (hasEnded) return new Promise(() => {})
  const fault = plan.get(++steps)
  if (steps === deleteAt) {
    stores.clear()
    notes.clear()
  }
  if (fault === 'fails') throw new Error('No answer')
  if (fault) {
    hasEnded = true
    onEnd()
    return new Promise(() => {})
  }
  return Promise.resolve(work())
}

function answerOf(body: string): Response {
  return {
    status: 200,
    headers: new Headers({ 'Content-Length': String(body.length) }),
    text: () => step(() => body),
    arrayBuffer: () => step(() => new TextEncoder().encode(body).buffer),
  } as unknown as Response
}

const request = (url: string, options: RequestInit) =>
  Promise.resolve(
    url.endsWith('/planet')
      ? new Response(
          JSON.stringify({ tiles: [`${url}/${version}/{z}/{x}/{y}.pbf`] }),
        )
      : new Response(options.method === 'HEAD' ? null : 'abc', {
          headers: { 'Content-Length': '3' },
        }),
  )
const save = () => saveMap(trip, area, { request })

/** The browser gives each lock back when the app ends. */
let locks = new Set<string>()
async function requestLock(
  name: string,
  _options: unknown,
  work: (lock: unknown) => Promise<unknown>,
) {
  const held = locks
  if (held.has(name)) return work(null)
  held.add(name)
  try {
    return await work({ name })
  } finally {
    held.delete(name)
  }
}

beforeEach(() => {
  vi.stubGlobal('navigator', { onLine: true, locks: { request: requestLock } })
  vi.stubGlobal('localStorage', {
    getItem: (name: string) => notes.get(name) ?? null,
    setItem: (name: string, value: string) => {
      if (!hasEnded) notes.set(name, value)
    },
    removeItem: (name: string) => {
      if (!hasEnded) notes.delete(name)
    },
  })
  vi.stubGlobal('caches', {
    // This way to read makes no cache, but open does.
    match: (tile: string, { cacheName = '' }: MultiCacheQueryOptions) =>
      step(() => {
        const body = stores.get(cacheName)?.get(tile)
        return body === undefined ? undefined : answerOf(body)
      }),
    keys: () => step(() => [...stores.keys()]),
    has: (name: string) => step(() => stores.has(name)),
    delete: (name: string) => step(() => stores.delete(name)),
    open: (name: string) =>
      step(() => {
        const entries = stores.get(name) ?? new Map<string, string>()
        stores.set(name, entries)
        return {
          put: async (tile: string, response: Response) => {
            const body = await response.text()
            return step(() => void entries.set(tile, body))
          },
          match: (tile: string) =>
            step(() => {
              const body = entries.get(tile)
              return body === undefined ? undefined : answerOf(body)
            }),
        }
      }),
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
})

interface Start {
  readonly map?: SavedMap
  /** The older copy, when a second save broke off in the middle. */
  readonly older?: SavedMap
}
const copy = () =>
  new Map([...stores].map(([name, all]) => [name, new Map(all)]))

const starts: Readonly<Record<string, () => Promise<Start>>> = {
  'no map': () => Promise.resolve({}),
  'one map': async () => ({ map: await save() }),
  'one map without its list': async () => {
    const map = await save()
    notes.clear()
    return { map }
  },
  'two copies and the old list': async () => {
    const older = await save()
    const [tiles, list] = [copy(), notes.get(key)!]
    const map = await save()
    for (const [name, all] of tiles) stores.set(name, all)
    notes.set(key, list)
    return { map, older }
  },
}

type Work = (start: Start) => Promise<unknown>
interface Result {
  readonly start: Start
  /** Undefined when the work failed or the app ended. */
  readonly answer: unknown
}

/** Runs the work with these faults, and starts the app again after it. */
async function run(
  begin: () => Promise<Start>,
  work: Work,
  faults: ReadonlyMap<number, Fault>,
) {
  stores = new Map()
  notes = new Map()
  locks = new Set()
  hasEnded = false
  plan = new Map()
  const start = await begin()
  const onDisk = new Map(notes)
  steps = 0
  plan = faults
  // The app ends without an answer, so nobody can wait for the work.
  const ended = new Promise<undefined>((resolve) => {
    onEnd = () => resolve(undefined)
  })
  const answer = await Promise.race([work(start).catch(() => undefined), ended])
  plan = new Map()
  if (hasEnded) locks = new Set()
  hasEnded = false
  return { result: { start, answer } as Result, all: steps, onDisk }
}

type Rule = (result: Result) => Promise<void>

async function check(
  begin: () => Promise<Start>,
  work: Work,
  rule: Rule,
  faults: ReadonlyMap<number, Fault>,
): Promise<number> {
  const canLose = [...faults.values()].includes('ends the app')
  let all = 0
  // The phone can lose the last change of localStorage at the end of the app.
  for (const isLost of canLose ? [false, true] : [false]) {
    const { result, onDisk, ...rest } = await run(begin, work, faults)
    all = rest.all
    if (isLost) notes = new Map(onDisk)
    try {
      await rule(result)
    } catch (cause) {
      const when = JSON.stringify([...faults])
      throw new Error(`Faults ${when}, list lost: ${isLost}`, { cause })
    }
  }
  return all
}

async function everyMoment(
  fault: Fault,
  begin: () => Promise<Start>,
  work: Work,
  rule: Rule,
): Promise<void> {
  for (let at = 1; ; at++) {
    const all = await check(begin, work, rule, new Map([[at, fault]]))
    if (all < at) break
  }
}

/** One step fails, and then a second one goes wrong too. */
async function everyPair(
  fault: Fault,
  begin: () => Promise<Start>,
  work: Work,
  rule: Rule,
): Promise<void> {
  const { all } = await run(begin, work, new Map())
  for (let first = 1; first <= all; first++)
    for (let at = first + 1; ; at++) {
      const faults = new Map<number, Fault>([
        [first, 'fails'],
        [at, fault],
      ])
      if ((await check(begin, work, rule, faults)) < at) break
    }
}

const names = Object.keys(starts)
const faults: readonly Fault[] = ['fails', 'ends the app']
const cases = faults.flatMap((kind) =>
  names.map((name) => [kind, name] as const),
)

const afterSave: Rule = async ({ start, answer }) => {
  const now = await restoreMap(trip, 'bodies')
  if (answer) expect(now).toEqual(answer)
  else if (start.map) expect(now).not.toBeNull()
  // An older copy never comes back while a newer one is whole.
  if (start.older) expect(now?.cache).not.toBe(start.older.cache)
}
const afterRemoval: Rule = async ({ start, answer }) => {
  const now = await restoreMap(trip, 'bodies')
  if (answer === true) {
    expect(now).toBeNull()
    expect(await savedMaps()).toEqual([])
  } else if (now) expect(now.cache).toBe(start.map!.cache)
}
const remove: Work = ({ map }) => removeMap(map!)
const withMap = cases.filter(([, name]) => name !== 'no map')

it.each(cases)(
  'keeps a whole map when a step of a save %s, with %s before',
  async (fault, name) => {
    await everyMoment(fault, starts[name], save, afterSave)
  },
)

it.each(cases)(
  'keeps a whole map when a step of a save fails and a later one %s, with %s before',
  async (fault, name) => {
    await everyPair(fault, starts[name], save, afterSave)
  },
)

it.each(withMap)(
  'removes all or keeps the map when a step of a removal %s, with %s before',
  async (fault, name) => {
    await everyMoment(fault, starts[name], remove, afterRemoval)
  },
)

it.each(withMap)(
  'removes all or keeps the map when a step of a removal fails and a later one %s, with %s before',
  async (fault, name) => {
    await everyPair(fault, starts[name], remove, afterRemoval)
  },
)

it.each(faults)(
  'refuses an older choice when a step of a removal %s',
  async (fault) => {
    const begin = starts['two copies and the old list']
    const work: Work = ({ older }) => removeMap(older!)
    const rule: Rule = async ({ start, answer }) => {
      expect(answer).not.toBe(true)
      expect(await restoreMap(trip, 'bodies')).toEqual(start.map)
    }
    await everyMoment(fault, begin, work, rule)
    await everyPair(fault, begin, work, rule)
  },
)

it.each(withMap)(
  'finds the map again after a step of a look %s, with %s before',
  async (fault, name) => {
    for (const work of [() => restoreMap(trip), () => savedMaps()])
      await everyMoment(fault, starts[name], work, async ({ start }) => {
        expect(await restoreMap(trip, 'bodies')).toEqual(start.map)
        expect(await savedMaps()).toEqual([start.map])
      })
  },
)

it.each(names.filter((name) => name !== 'no map'))(
  'never makes a deleted map again while something reads it, with %s before',
  async (name) => {
    const reads: readonly Work[] = [
      () => restoreMap(trip),
      () => restoreMap(trip, 'bodies'),
      () => savedMaps(),
      () => hasSavedMap(trip),
      // Plan, Today and the question before a delete can read at the same time.
      () =>
        Promise.all([restoreMap(trip), hasSavedMap(trip), restoreMap(trip)]),
      ({ map }) => readTile(map!, map!.tiles[0]),
    ]
    for (const read of reads) {
      for (let at = 1; ; at++) {
        deleteAt = 0
        const { result, all } = await run(
          starts[name],
          (start) => {
            deleteAt = at
            return read(start)
          },
          new Map(),
        )
        deleteAt = 0
        if (all < at) break
        expect(result.start.map).toBeDefined()
        const left = [...stores.keys(), ...notes.keys()]
        expect(left, `delete before step ${at}`).toEqual([])
      }
    }
  },
)
