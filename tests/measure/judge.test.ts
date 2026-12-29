import { deepEqual, equal, throws } from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { browsers, steps, summarize, type Run } from './numbers.ts'
import { calibrate, judge } from './judge.ts'

function run(id: number, time = 100, faults = 0): Run {
  const summary = summarize([
    {
      sample: true,
      retry: 0,
      passed: true,
      spans: steps.map((name) => ({ name, ms: time, error: false })),
    },
  ])
  const data = { ...summary, offlineBytes: 5000000 }
  return {
    run: id,
    attempt: 1,
    sha: 'a'.repeat(40),
    at: '2026-12-29T00:00:00Z',
    browsers: { chromium: data, firefox: data, webkit: data },
    extra: [
      { name: 'offline.bytes', value: 5000000, unit: 'bytes', limit: null },
      { name: 'packages.known', value: faults, unit: 'faults', limit: 0 },
    ],
  }
}

const trials = Array.from({ length: 10 }, (_, i) => run(i + 1, 96 + i))
const past = Array.from({ length: 6 }, (_, i) => run(20 + i))

void test('the recorded timings cover three visits and distinguish one delay from two', () => {
  const file = new URL('./noise.json', import.meta.url)
  const profile = JSON.parse(readFileSync(file, 'utf8')) as ReturnType<
    typeof calibrate
  >
  const key = 'webkit.save.p95'
  const times = profile.ranges[key].values
  const history = profile.runs.map((id, i) => {
    const result = run(id)
    result.sha = profile.sha
    for (const point of result.extra) {
      const series = profile.ranges[point.name]
      if (series) point.value = series.values[i]
    }
    for (const name of browsers) {
      const data = structuredClone(result.browsers[name])
      result.browsers[name] = data
      data.retryRate = profile.ranges[name + '.retries'].values[i]
      data.offlineBytes = profile.ranges['offline.bytes'].values[i]
      for (const step of steps) {
        // Each of the three visits saves the import and one batch of 31 routes.
        const n = step === 'save' || step === 'map.ready' ? 6 : 3
        const median = profile.ranges[[name, step, 'p50'].join('.')]
        const slow = profile.ranges[[name, step, 'p95'].join('.')]
        equal(median.n, n)
        equal(slow.n, n)
        data.steps[step] = {
          n,
          p50: median.values[i],
          p95: slow.values[i],
        }
      }
    }
    return result
  })
  for (const [i, current] of history.entries()) {
    const quiet = judge(current, history.slice(0, i), profile)
    if (i >= 6) deepEqual(quiet.missing, [])
    deepEqual(quiet.watch, [])
    deepEqual(quiet.alarms, [])
  }
  const delay = Math.max(...times) * 10 + 1000
  const once = structuredClone(history.at(-1)!)
  once.run++
  once.browsers.webkit.steps.save.p95 = delay
  const twice = { ...once, run: once.run + 1 }
  deepEqual(
    judge(once, history, profile).watch.map((p) => p.name),
    [key],
  )
  deepEqual(
    judge(twice, [...history, once], profile).alarms.map((p) => p.name),
    [key],
  )
  const recovered = { ...history.at(-1)!, run: twice.run }
  deepEqual(judge(recovered, [...history, once], profile).alarms, [])
})

void test('calibration needs ten distinct runs of one commit with the same metrics', () => {
  throws(() => calibrate(trials.slice(1)))
  throws(() => calibrate([...trials.slice(1), trials[1]]))
  throws(() => calibrate([...trials, { ...run(11), sha: 'b'.repeat(40) }]))
  throws(() => calibrate([...trials, { ...run(11), extra: [] }]))
  const noise = calibrate([...trials].reverse())
  deepEqual(
    noise.runs,
    trials.map((r) => r.run),
  )
  deepEqual(noise.ranges['chromium.start.p50'], {
    n: 1,
    min: 96,
    median: 100.5,
    max: 105,
    unit: 'ms',
    values: [96, 97, 98, 99, 100, 101, 102, 103, 104, 105],
  })
})

void test('a batch of 31 routes and 31 separate writes cannot share a save limit', () => {
  const key = 'webkit.save.p95'
  const saves = ['webkit.save.p50', key]
  function sample(id: number, n: number, ms = 100) {
    const r = run(id)
    r.browsers.webkit = structuredClone(r.browsers.webkit)
    r.browsers.webkit.steps.save = { n, p50: ms, p95: ms }
    return r
  }
  const old = trials.map((r) => sample(r.run, 96, 5000))
  const batch = trials.map((r) => sample(r.run, 6))
  const profile = calibrate(batch)
  const before = sample(30, 6, 300)
  const after = sample(31, 6, 400)
  const older = [...batch, before]
  for (const report of [
    judge(after, older, calibrate(old)),
    judge(after, [...batch, sample(30, 96, 300)], profile),
    judge(after, [...old, before], profile),
  ]) {
    deepEqual(report.missing, saves)
    deepEqual(report.watch, [])
    deepEqual(report.alarms, [])
  }
  equal(profile.ranges[key].n, 6)
  const mixed = judge(
    after,
    [...batch.slice(0, 5), ...old.slice(5), before],
    profile,
  )
  deepEqual(
    mixed.alarms.map((alarm) => alarm.name),
    saves,
  )
  equal(mixed.alarms[0].n, 6)
  equal(mixed.alarms[0].baseline, 100)
  throws(() => judge(sample(31, 0), older, profile))
  delete profile.ranges[key].n
  deepEqual(judge(after, older, profile).missing, [key])
})

void test('a short sample cannot set the noise for all future runs', () => {
  function withSaves(id: number, n: number) {
    const data = run(id)
    data.browsers.webkit = structuredClone(data.browsers.webkit)
    data.browsers.webkit.steps.save.n = n
    return data
  }
  const full = trials.map((r) => withSaves(r.run, 96))
  throws(
    () => calibrate([...full, withSaves(11, 73)]),
    /sample count for webkit save/,
  )
  throws(
    () => calibrate(trials.map((r) => withSaves(r.run, 0))),
    /sample count/,
  )
})

void test('a range must agree with its recorded runs before it can trigger an alarm', () => {
  const compare = (noise: ReturnType<typeof calibrate>) =>
    judge(run(27, 170), [run(26, 160), ...past], noise)
  const missing = calibrate(trials)
  missing.ranges['webkit.start.p50'].values.pop()
  throws(() => compare(missing))
  const smaller = calibrate(trials)
  smaller.ranges['webkit.start.p50'].max = 101
  throws(() => compare(smaller))
})

void test('normal variation, one slow host and one repeated workflow give no alarm', () => {
  const noise = calibrate(trials)
  equal(judge(run(27, 110), [run(26, 110), ...past], noise).alarms.length, 0)
  equal(judge(run(27, 800), past, noise).alarms.length, 0)
  equal(judge(run(27, 100), [run(26, 800), ...past], noise).alarms.length, 0)
  equal(judge(run(27, 800), [run(27, 800), ...past], noise).alarms.length, 0)
  equal(judge(run(27, 800), [run(26, 800)], noise).alarms.length, 0)
})

void test('two large slowdowns beat the noise and a large historical spread raises the floor', () => {
  const noise = calibrate(trials)
  const previous = [run(26, 160), ...past]
  const report = judge(run(27, 170), previous, noise)
  const alarm = report.alarms.find((a) => a.name === 'webkit.save.p95')
  equal(alarm?.value, 170)
  equal(alarm?.baseline, 100)
  equal(alarm?.previous, 160)
  equal(report.points.find((p) => p.name === 'webkit.save.p95')?.value, 170)
  const uneven = past.map((r, i) => run(r.run, i % 2 ? 80 : 120))
  equal(judge(run(27, 170), [run(26, 160), ...uneven], noise).alarms.length, 0)
})

void test('an explicit limit needs no history and an uncalibrated time cannot alert', () => {
  const noise = calibrate(trials)
  const result = judge(run(27, 200, 1), [], noise)
  deepEqual(
    result.alarms.map((a) => a.name),
    ['packages.known'],
  )
  delete noise.ranges['firefox.start.p95']
  const after = judge(run(27, 200), [run(26, 190), ...past], noise)
  equal(
    after.alarms.some((a) => a.name === 'firefox.start.p95'),
    false,
  )
})
