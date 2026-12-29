import { equal, notEqual, throws } from 'node:assert/strict'
import { test } from 'node:test'
import { decide, ticket, type Finding, type Issue } from './issues.ts'

const finding: Finding = {
  kind: 'walk',
  name: 'missing-name',
  screen: 'ae3030f8ae3030f8',
  seed: 559,
  path: [4, 2],
  words: ['Edit trip', 'Type words'],
  run: 1234,
  trace: 4567,
  picture: 4567,
}

function issue(number: number, sample = finding): Issue {
  return {
    number,
    state: 'open',
    user: { login: 'github-actions[bot]', type: 'Bot' },
    labels: [{ name: 'auto-found' }],
    body: ticket(sample).body,
  }
}

void test('a fault owns one issue across seeds, repairs and a return', () => {
  const next = { ...finding, seed: 27, run: 2345 }
  equal(ticket(finding).fingerprint, ticket(next).fingerprint)
  equal(
    ticket(finding).body.includes('Import sample, Edit trip, Type words'),
    true,
  )
  equal(
    ticket({ ...finding, name: 'early-save' }).title.includes('before Save'),
    true,
  )
  equal(
    ticket({ ...finding, name: 'overflow' }).title.includes('sideways'),
    true,
  )
  notEqual(
    ticket(finding).fingerprint,
    ticket({ ...next, name: 'dead-end' }).fingerprint,
  )
  equal(decide([], finding).action, 'create')
  const known = issue(7)
  equal(decide([known], next).action, 'skip')
  known.state = 'closed'
  const reopened = decide([known], next)
  equal(reopened.action, 'reopen')
  equal(reopened.number, 7)
})

void test('three open issues stop creates and reopens, including reports from outside', () => {
  const open = [1, 2, 3].map((n) => ({
    ...issue(n),
    user: { login: 'other', type: 'User' },
  }))
  equal(decide(open, finding).action, 'full')
  equal(
    decide([...open, { ...issue(4), state: 'closed' }], finding).action,
    'full',
  )
  equal(decide(open.slice(1), finding).action, 'create')
  equal(decide([{ ...issue(7), labels: [] }], finding).action, 'skip')
})

void test('only the drill can close its own issue with proof of a repair', () => {
  const drill: Finding = { ...finding, kind: 'drill' }
  const known = issue(11, drill)
  equal(decide([known], drill, true).action, 'close')
  equal(decide([issue(2)], finding, true).action, 'skip')
  equal(decide([{ ...known, state: 'closed' }], drill).action, 'skip')
  equal(decide([], drill, true).action, 'skip')
})

void test('a number has one fingerprint and a report cannot supply links or markup', () => {
  const metric: Finding = {
    ...finding,
    kind: 'metric',
    name: 'chromium.start.p95',
    value: 350,
    limit: 200,
    unit: 'ms',
  }
  const report = ticket(metric)
  equal(
    report.fingerprint,
    ticket({ ...metric, value: 410, limit: 220 }).fingerprint,
  )
  for (const word of ['Seed', 'Trace', 'Picture', '350', '200', 'fingerprint'])
    equal(report.body.includes(word), true)
  throws(() => ticket({ ...metric, name: '<tag>' }))
  throws(() => ticket({ ...metric, trace: -3 }))
  throws(() => ticket({ ...finding, seed: Number.NaN }))
  throws(() => ticket({ ...finding, screen: 'bad link' }))
  throws(() => ticket({ ...finding, words: ['Edit trip'] }))
  throws(() =>
    ticket({ ...finding, words: ['Edit trip', '[link](https://example.org)'] }),
  )
})
