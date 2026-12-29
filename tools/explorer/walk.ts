export const descriptions = {
  'missing-name': 'A control has no name',
  'page-error': 'The page reports an error',
  'dead-end': 'The page has no way on',
  'lost-words': 'Words go away without a question',
  'slow-step': 'A step takes more than five seconds',
  overflow: 'The page scrolls sideways on a phone',
  'early-save': 'The trip changes before Save',
}
export type Fault = keyof typeof descriptions
export const faults = Object.keys(descriptions) as Fault[]
export type Engine = 'chromium' | 'blood' | 'playwright'

export function drillSteps(fault: Fault) {
  if (fault === 'slow-step') return ['Edit trip', 'Continue']
  if (fault === 'early-save' || fault === 'lost-words')
    return ['Edit trip', 'Type words']
  return ['Edit trip']
}

// Only these fixed words may appear in the report. Never keep text from a trip.
export const actionNames: readonly string[] = [
  'Edit trip',
  'Type words',
  'Continue',
  'Save',
  'Cancel',
  'Close',
  'Back',
  'Trips',
  'Add',
  'Settings',
  'Map',
  'Search',
  'Next',
  'Previous',
  'Open a day',
  'Open a tab',
  'Open a link',
  'Change a choice',
  'Tap a button',
]

export function checkWords(words: unknown, count: number): words is string[] {
  return (
    Array.isArray(words) &&
    words.length === count &&
    words.every(
      (word) => typeof word === 'string' && actionNames.includes(word),
    )
  )
}

export interface Observation {
  pageError: boolean
  changed: boolean
  submittedTrip: boolean
  overflow: boolean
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
  words: readonly string[]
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

export function choices<
  T extends { field: boolean; banner: boolean; drill?: boolean },
>(actions: T[], typed: boolean, mode: string, step = 0) {
  if (mode === 'normal') return actions.filter((a) => !a.field || !typed)
  return actions.filter((a) => (step === 0 ? a.banner : a.drill))
}

export function detect(o: Observation): Fault | undefined {
  if (o.pageError) return 'page-error'
  if (o.changed && !o.submittedTrip) return 'early-save'
  if (o.wordsGone && !o.consent) return 'lost-words'
  if (o.unnamed) return 'missing-name'
  if (o.ways === 0) return 'dead-end'
  if (o.duration > 5000) return 'slow-step'
  if (o.overflow) return 'overflow'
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
    first.words.length === first.path.length &&
    second.words.length === second.path.length &&
    first.words.every((word, i) => word === second.words[i]) &&
    first.path.every((value, i) => value === second.path[i])
  )
}

export function repeat(first: Trip, second: Trip) {
  return Boolean(
    first.fault && first.fault === second.fault && samePath(first, second),
  )
}
