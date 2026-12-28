import { deepStrictEqual, equal, throws } from 'node:assert/strict'
import { test } from 'node:test'
import { numbers, walk } from './evidence.ts'
import { ticket, type Issue } from './issues.ts'

const proof = { run: 28, trace: 30, picture: 31 }
const replay = {
  engine: 'playwright',
  seed: 559,
  path: [1],
  screen: 'a'.repeat(16),
  fault: 'missing-name',
  stage: 'complete',
} as const

void test('a replay on another screen or without a repair cannot close the drill', () => {
  const trial = { ...replay, engine: 'chromium' } as const
  const repaired = { ...replay, fault: undefined }
  const planted = { trial, replay, repaired }
  const record = {
    seed: 559,
    replay,
    runs: { chromium: trial },
    confirmedBy: 'chromium',
    planted,
  } as const
  equal(walk(record, proof)?.kind, 'drill')
  throws(() =>
    walk({ ...record, planted: { ...planted, repaired: replay } }, proof),
  )
  throws(() =>
    walk(
      {
        ...record,
        planted: { ...planted, repaired: { ...repaired, path: [0] } },
      },
      proof,
    ),
  )
  const sample = { ...record, planted: undefined }
  equal(walk(sample, proof)?.kind, 'walk')
  throws(() =>
    walk({ ...sample, replay: { ...replay, screen: '0'.repeat(16) } }, proof),
  )
  equal(walk({ ...sample, confirmedBy: null }, proof), undefined)
})

void test('after a repair, check the original limit even if history changes', () => {
  const point = { name: 'firefox.import.p95', value: 88, unit: 'ms', limit: 72 }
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
