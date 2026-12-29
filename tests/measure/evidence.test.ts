import { deepStrictEqual, equal, throws } from 'node:assert/strict'
import { test } from 'node:test'
import { drillSteps, faults } from '../../tools/explorer/walk.ts'
import { numbers, walk, type Drill } from './evidence.ts'
import { ticket, type Issue } from './issues.ts'

const proof = { run: 28, trace: 30, picture: 31 }
const replay = {
  engine: 'playwright',
  seed: 559,
  path: [1],
  words: ['Edit trip'],
  trace: '1'.repeat(32),
  screen: 'a'.repeat(16),
  fault: 'missing-name',
  stage: 'complete',
} as const

void test('only seven different faults with real repeats and repairs can close the drill', () => {
  const trial = {
    ...replay,
    engine: 'chromium',
    trace: '2'.repeat(32),
  } as const
  const drills = faults.map((fault) => {
    const words = drillSteps(fault)
    const steps = { words, path: words.map((_, i) => i + 1) }
    return {
      trial: { ...trial, ...steps, fault },
      replay: { ...replay, ...steps, fault },
      repaired: {
        ...replay,
        ...steps,
        trace: '3'.repeat(32),
        fault: undefined,
      },
    }
  })
  const record = {
    seed: 559,
    replay,
    runs: { chromium: trial },
    confirmedBy: 'chromium',
    drills,
  } as const
  const drill = walk(record, proof)
  equal(drill?.kind, 'drill')
  equal(drill?.name, 'missing-name')
  deepStrictEqual(drill?.words, ['Edit trip'])
  throws(() => walk({ ...record, drills: drills.slice(1) }, proof))
  const last = drills.at(-1)!
  const { repaired } = last
  const replace = (entry: Drill) =>
    walk({ ...record, drills: [...drills.slice(0, -1), entry] }, proof)
  throws(() => replace(drills[0]))
  throws(() => replace({ ...last, repaired: { ...repaired, path: [1, 0] } }))
  throws(() => replace({ ...last, repaired: { ...repaired, stage: 'walk' } }))
  throws(() =>
    replace({ ...last, repaired: { ...repaired, trace: replay.trace } }),
  )
  throws(() =>
    replace({ ...last, replay: { ...last.replay, fault: 'dead-end' } }),
  )
  throws(() =>
    replace({ ...last, replay: { ...last.replay, screen: 'b'.repeat(16) } }),
  )
  const sample = { ...record, drills: [] }
  equal(walk(sample, proof)?.kind, 'walk')
  throws(() =>
    walk({ ...sample, replay: { ...replay, words: ['Save'] } }, proof),
  )
  throws(() =>
    walk({ ...sample, replay: { ...replay, trace: trial.trace } }, proof),
  )
  throws(() => walk({ ...sample, confirmedBy: 'blood' }, proof))
  throws(() =>
    walk({ ...sample, replay: { ...replay, screen: '0'.repeat(16) } }, proof),
  )
  equal(walk({ ...sample, confirmedBy: null }, proof), undefined)
})

void test('after a repair, check the original limit even if history changes', () => {
  const point = {
    name: 'firefox.save.p95',
    value: 88,
    unit: 'ms',
    limit: 72,
    n: 96,
  }
  const data = {
    run: 28,
    at: '2026-12-29T17:00:00Z',
    previousAt: '2026-12-28T17:00:00Z',
    alarms: [point],
    points: [point],
  }
  const before = numbers(data, proof, [])
  const issue: Issue = {
    number: 8,
    state: 'closed',
    closed_at: '2026-12-29T02:00:00Z',
    user: { login: 'github-actions[bot]', type: 'Bot' },
    labels: [{ name: 'auto-found' }],
    body: ticket(before[0]).body,
  }
  deepStrictEqual(numbers({ ...data, alarms: [] }, proof, [issue]), before)
  // After batching, the next six saves cannot reopen a repair with the old 96-save limit.
  const batch = { ...point, n: 6 }
  deepStrictEqual(
    numbers({ ...data, alarms: [], points: [batch] }, proof, [issue]),
    [],
  )
  const confirmed = numbers(
    { ...data, alarms: [batch], points: [batch] },
    proof,
    [issue],
  )
  equal(confirmed.length, 1)
  equal(ticket(confirmed[0]).fingerprint, ticket(before[0]).fingerprint)
  throws(() => ticket({ ...before[0], n: 0 }))
  equal(
    numbers({ ...data, alarms: [], points: [{ ...point, value: 72 }] }, proof, [
      issue,
    ]).length,
    0,
  )
  equal(
    numbers({ ...data, alarms: [] }, proof, [{ ...issue, user: null }]).length,
    0,
  )
  equal(
    numbers(
      { ...data, alarms: [], previousAt: '2026-12-29T05:00:00Z' },
      proof,
      [issue],
    ).length,
    0,
  )
  equal(
    numbers({ ...data, alarms: [], at: '2026-12-29T01:00:00Z' }, proof, [issue])
      .length,
    0,
  )
  throws(() => numbers({ ...data, run: 32 }, proof, []))
})
