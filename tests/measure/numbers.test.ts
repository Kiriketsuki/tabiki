import {
  deepEqual,
  equal,
  throws,
  match,
  doesNotMatch,
} from 'node:assert/strict'
import { test } from 'node:test'
import { distribution, summarize, readExtra, steps } from './numbers.ts'
import { page, withJudgment } from './history.ts'

void test('use the median and nearest rank p95 without losing the sample count', () => {
  deepEqual(distribution([8, 3, 1, 7]), { p50: 5, p95: 8, n: 4 })
  equal(distribution(Array.from({ length: 20 }, (_, i) => i + 1)).p95, 19)
  throws(() => distribution([]))
  throws(() => distribution([-1]))
})

const sample = {
  sample: true,
  retry: 0,
  passed: true,
  spans: steps.map((name) => ({ name, ms: 2, error: false })),
}

void test('omit failed attempts and deliberate errors, count a retry once per test', () => {
  const result = summarize([
    { ...sample, passed: false },
    { ...sample, retry: 1, passed: false },
    { ...sample, retry: 2 },
    { ...sample, sample: false },
  ])
  equal(result.tests, 2)
  equal(result.retried, 1)
  equal(result.retryRate, 0.5)
  deepEqual(result.steps.save, { p50: 2, p95: 2, n: 1 })
  const repeated = summarize([
    sample,
    {
      ...sample,
      spans: [
        ...sample.spans,
        { name: 'map.ready', ms: 8, error: false },
        { name: 'save', ms: 60, error: true },
      ],
    },
  ])
  deepEqual(repeated.steps['map.ready'], { p50: 2, p95: 8, n: 3 })
  deepEqual(repeated.steps.save, { p50: 2, p95: 2, n: 2 })
  throws(() => summarize([{ ...sample, spans: sample.spans.slice(1) }]))
})

void test('one extra script gives exactly one bounded measure', () => {
  const line = '{"name":"packages.known","value":1,"unit":"faults","limit":0}'
  deepEqual(readExtra(line + '\n'), JSON.parse(line))
  throws(() => readExtra(line + '\n' + line))
  throws(() => readExtra(line.replace('known', 'a|b')))
  throws(() => readExtra(line.replace('1', '-1')))
  throws(() => readExtra(line.replace('limit', 'other')))
})

void test('one page shows the newest thirty runs in order, with all browsers and extra measures', () => {
  const data = { ...summarize([sample]), offlineBytes: 332 }
  const history = Array.from({ length: 33 }, (_, i) => ({
    run: 1000 + i,
    attempt: 1,
    sha: 'a'.repeat(40),
    at: '2026-12-28T12:00:00Z',
    browsers: {
      chromium: data,
      firefox: data,
      webkit: { ...data, offlineBytes: 333 },
    },
    extra: [{ name: 'offline.bytes', value: 333, unit: 'bytes', limit: null }],
  }))
  const again = { ...history[32], attempt: 2 }
  const html = page([...history, again])
  match(html, /runs\/1032\/attempts\/2/)
  doesNotMatch(html, /runs\/1032\/attempts\/1/)
  match(html, /<!doctype html>/i)
  doesNotMatch(html, /<(?:script|link|img|iframe)\b|url\(/i)
  match(html, /<table/)
  equal((html.match(/<tbody>/g) ?? []).length, 3)
  doesNotMatch(html, /offline\.bytes|href="#Other"|to watch/)
  equal((html.match(/<td>332 bytes<\/td>/g) ?? []).length, 60)
  equal((html.match(/<td>333 bytes<\/td>/g) ?? []).length, 30)
  throws(() => page([{ ...history[0], sha: '<script>' }]))
  for (const name of ['Chromium', 'Firefox', 'WebKit'])
    match(html, new RegExp(name))
  match(html, /runs\/1003/)
  doesNotMatch(html, /runs\/1002/)
  equal(html.indexOf('runs/1032') < html.indexOf('runs/1031'), true)
})

void test('show the current judgment first and give each extra measure a readable name', () => {
  const data = { ...summarize([sample]), offlineBytes: 400 }
  const run = {
    run: 30,
    attempt: 1,
    sha: 'b'.repeat(40),
    at: '2026-12-28T12:00:00Z',
    browsers: { chromium: data, firefox: data, webkit: data },
    extra: [
      { name: 'offline.bytes', value: 400, unit: 'bytes', limit: null },
      { name: 'packages.known', value: 0, unit: 'faults', limit: 0 },
      { name: 'archive.file-size', value: 200, unit: 'bytes', limit: null },
    ],
  }
  const result = {
    run: 30,
    at: run.at,
    alarms: [],
    watch: [{}, {}],
    missing: ['save'],
  }
  const latest = withJudgment(run, result)
  const html = page([latest])
  equal((html.match(/<tbody>/g) ?? []).length, 4)
  match(html, /Known package faults/)
  match(html, /Archive file size/)
  doesNotMatch(html, /offline\.bytes|packages\.known/)
  match(html, /No alarm, 2 to watch/)
  match(html, /1 needs more runs/)
  equal(html.indexOf('No alarm') < html.indexOf('<nav'), true)
  match(
    page([withJudgment(run, { ...result, alarms: [{}], missing: [] })]),
    /1 alarm, 2 to watch/,
  )
  doesNotMatch(page([latest, { ...run, run: 31 }]), /to watch/)
  throws(() => withJudgment(run, { ...result, run: 31 }))
  throws(() => withJudgment(run, { ...result, at: '2026-12-28T12:01:00Z' }))
  throws(() =>
    page([{ ...latest, judgment: { ...latest.judgment, alarms: -1 } }]),
  )
})
