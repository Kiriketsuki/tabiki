import { deepStrictEqual, equal, notEqual } from 'node:assert/strict'
import { test } from 'node:test'
import {
  choices,
  choose,
  delivered,
  detect,
  repeat,
  type Observation,
} from './walk.ts'

const clear: Observation = {
  overflow: false,
  changed: false,
  submittedTrip: false,
  pageError: false,
  ways: 1,
  wordsGone: false,
  consent: false,
  duration: 130,
  unnamed: false,
}

void test('the same seed repeats the choices among the current controls', () => {
  const path = (seed: number) => {
    const next = choose(seed)
    return [4, 1, 9, 12, 2, 5].map((n) => next(n))
  }
  deepStrictEqual(path(7), path(7))
  notEqual(path(7).join(), path(8).join())
  equal(path(0)[1], 0)
})

void test('each of seven faults has a separate signal', () => {
  equal(detect(clear), undefined)
  equal(detect({ ...clear, pageError: true }), 'page-error')
  equal(detect({ ...clear, ways: 0 }), 'dead-end')
  equal(detect({ ...clear, wordsGone: true }), 'lost-words')
  equal(detect({ ...clear, wordsGone: true, consent: true }), undefined)
  equal(detect({ ...clear, duration: 12_000 }), 'slow-step')
  equal(detect({ ...clear, unnamed: true }), 'missing-name')
  equal(detect({ ...clear, overflow: true }), 'overflow')
  equal(detect({ ...clear, changed: true }), 'early-save')
  // A tap on Add or Save map can confirm another action, but cannot save the trip.
  equal(
    detect({ ...clear, changed: true, consent: true, submittedTrip: true }),
    undefined,
  )
  equal(
    detect({ ...clear, changed: true, consent: true, submittedTrip: false }),
    'early-save',
  )
})

void test('the drill opens the trip even when more map controls arrive', () => {
  const banner = { index: 0, banner: true, field: false }
  const field = { index: 1, banner: false, field: true }
  const map = { index: 2, banner: false, field: false }
  const first = [banner]
  const later = [banner, field, map]
  const pick = (items: typeof later, mode: string) => {
    const pool = choices(items, false, mode)
    return pool[choose(867362119)(pool.length)]
  }
  equal(pick(first, 'plant'), banner)
  equal(pick(later, 'plant'), banner)
  equal(pick(later, 'repaired'), banner)
  deepStrictEqual(choices(later, false, 'normal'), later)
  deepStrictEqual(choices(later, true, 'normal'), [banner, map])
  deepStrictEqual(choices([map], false, 'plant'), [])
  const marked = { ...field, drill: true }
  deepStrictEqual(choices([map, marked], false, 'plant', 1), [marked])
  deepStrictEqual(choices([map, marked], false, 'repaired', 1), [marked])
})

void test('the last page must deliver every finished span, even a second save', () => {
  const first = { name: 'save', spanId: '1' }
  const last = { name: 'save', spanId: '2' }
  const finished = [first, last]
  equal(delivered(finished, [first, first]), false)
  equal(delivered(finished, [first, { ...last, name: 'start' }]), false)
  equal(delivered(finished, [last, first]), true)
  equal(delivered([last], [first, last]), true)
  equal(delivered([], []), false)
})

void test('a different path or a second Bloodwright run cannot confirm a fault', () => {
  const trial = {
    engine: 'chromium',
    seed: 7,
    path: [2, 8],
    words: ['Edit trip', 'Type words'],
    fault: 'dead-end',
    screen: 'dialog',
  } as const
  const replay = { ...trial, engine: 'playwright' } as const
  equal(repeat(trial, replay), true)
  equal(repeat(trial, trial), false)
  equal(repeat(trial, { ...replay, path: [2, 4] }), false)
  equal(repeat(trial, { ...replay, words: ['Edit trip', 'Save'] }), false)
  equal(repeat(trial, { ...replay, seed: 5 }), false)
  equal(repeat(trial, { ...replay, fault: undefined }), false)
  equal(repeat(trial, { ...replay, screen: 'page' }), false)
  equal(
    repeat({ ...trial, fault: undefined }, { ...replay, fault: undefined }),
    false,
  )
})
