export const faults = [
  'page-error',
  'lost-words',
  'missing-name',
  'dead-end',
  'slow-step',
] as const
export type Fault = (typeof faults)[number]
export type Engine = 'chromium' | 'blood' | 'playwright'

export interface Observation {
  pageError: boolean
  ways: number
  wordsGone: boolean
  consent: boolean
  duration: number
  unnamed: boolean
}

export interface Trip {
  engine: Engine
  seed: number
  path: readonly number[]
  screen: string
  fault?: Fault
}

// One draw per step. The same visible choices and seed give the same path.
export function choose(seed: number) {
  let state = seed >>> 0
  return (count: number) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return Math.floor((state / 2 ** 32) * count)
  }
}

export function choices<T extends { field: boolean; banner: boolean }>(
  actions: T[],
  typed: boolean,
  mode: string,
) {
  // Only the drill needs one fixed tap to reach the control under test.
  return actions.filter((a) =>
    mode === 'normal' ? !a.field || !typed : a.banner,
  )
}

export function detect(o: Observation): Fault | undefined {
  if (o.pageError) return 'page-error'
  if (o.wordsGone && !o.consent) return 'lost-words'
  if (o.unnamed) return 'missing-name'
  if (o.ways === 0) return 'dead-end'
  if (o.duration > 5000) return 'slow-step'
}

type Span = { spanId: string; name: string }

// A walk can change pages. The file also contains spans from earlier pages.
export function delivered(
  finished: readonly Span[],
  received: readonly Span[],
) {
  const names = new Map(received.map((s) => [s.spanId, s.name]))
  return (
    finished.length > 0 && finished.every((s) => names.get(s.spanId) === s.name)
  )
}

export function samePath(first: Trip, second: Trip) {
  return (
    second.engine === 'playwright' &&
    first.seed === second.seed &&
    first.screen === second.screen &&
    first.path.length === second.path.length &&
    first.path.every((value, i) => value === second.path[i])
  )
}

export function repeat(first: Trip, second: Trip) {
  return Boolean(
    first.fault && first.fault === second.fault && samePath(first, second),
  )
}
