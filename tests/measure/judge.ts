import { ok } from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { latestRuns, recent } from './history.ts'
import {
  browsers,
  distribution,
  readExtra,
  steps,
  type Extra,
  type Run,
} from './numbers.ts'

type Range = {
  n?: number
  min: number
  median: number
  max: number
  unit: string
  values: number[]
}
type Profile = { sha: string; runs: number[]; ranges: Record<string, Range> }
type Point = Extra & { n?: number }
type Finding = Point & {
  limit: number
  baseline?: number
  previous?: number
}

function measures(run: Run) {
  const points = new Map<string, Point>()
  function put(point: Point) {
    ok(
      !points.has(point.name) &&
        Number.isFinite(point.value) &&
        point.value >= 0,
    )
    points.set(point.name, point)
  }
  for (const name of browsers) {
    const data = run.browsers[name]
    for (const step of steps) {
      const { n } = data.steps[step]
      ok(Number.isSafeInteger(n) && n > 0, 'Invalid timing sample count')
      for (const stat of ['p50', 'p95'] as const) {
        put({
          n,
          name: [name, step, stat].join('.'),
          value: data.steps[step][stat],
          unit: 'ms',
          limit: null,
        })
      }
    }
    put({
      name: name + '.retries',
      value: data.retryRate,
      unit: 'fraction',
      limit: null,
    })
  }
  for (const item of run.extra) put(readExtra(JSON.stringify(item)))
  return points
}

function checkRuns(runs: number[]) {
  ok(runs.length >= 10, 'Measure at least ten separate runs.')
  ok(
    runs.every((id, i) => Number.isSafeInteger(id) && id > (runs[i - 1] ?? 0)),
    'Use distinct runs in order.',
  )
}

export function calibrate(trials: Run[]): Profile {
  const ordered = [...trials].sort((a, b) => a.run - b.run)
  const runs = ordered.map((r) => r.run)
  checkRuns(runs)
  const sha = ordered[0].sha
  ok(
    /^[a-f0-9]{40}$/.test(sha) && trials.every((run) => run.sha === sha),
    'Repeat the same commit.',
  )
  for (const name of browsers) {
    for (const step of steps) {
      const count = ordered[0].browsers[name].steps[step].n
      ok(
        Number.isSafeInteger(count) &&
          count > 0 &&
          ordered.every((r) => r.browsers[name].steps[step].n === count),
        `Use the same positive sample count for ${name} ${step}.`,
      )
    }
  }
  const samples = ordered.map(measures)
  ok(samples.every((set) => set.size === samples[0].size))
  const ranges: Profile['ranges'] = {}
  for (const [name, { unit, n }] of samples[0]) {
    const values = samples.map((set) => {
      const metric = set.get(name)
      ok(metric && metric.unit === unit, 'Measure the same things in each run.')
      return metric.value
    })
    ranges[name] = {
      ...(n === undefined ? {} : { n }),
      min: Math.min(...values),
      median: distribution(values).p50,
      max: Math.max(...values),
      unit,
      values,
    }
  }
  return { sha, runs, ranges }
}

function allowance(values: number[], baseline: number, range: Range) {
  const deviations = values.map((v) => Math.abs(v - baseline))
  const spread = range.max - range.min
  const minimum =
    range.unit === 'ms'
      ? Math.max(5, baseline * 0.1)
      : range.unit === 'bytes'
        ? Math.max(4096, baseline * 0.01)
        : range.unit === 'fraction'
          ? 0.02
          : 0
  // Six median absolute deviations resist outliers. Never go below the measured noise.
  return Math.max(minimum, 1.5 * spread, 6 * distribution(deviations).p50)
}

export function judge(current: Run, history: Run[], profile: Profile) {
  checkRuns(profile.runs)
  ok(/^[a-f0-9]{40}$/.test(profile.sha))
  for (const { min, median, max, values } of Object.values(profile.ranges)) {
    ok(
      values.length === profile.runs.length &&
        min === Math.min(...values) &&
        median === distribution(values).p50 &&
        max === Math.max(...values),
      'The noise range must match its trials.',
    )
  }
  const earlier = latestRuns(history)
    .filter((r) => r.run < current.run)
    .slice(0, 11)
  const [previous, ...past] = earlier.map(measures)
  const alarms: Finding[] = []
  const watch: Finding[] = []
  const missing: string[] = []
  const points = measures(current)
  for (const [name, point] of points) {
    const { unit, value } = point
    if (point.limit !== null) {
      // A fixed limit is an absolute rule, such as zero known package faults.
      if (value > point.limit) alarms.push({ ...point, limit: point.limit })
      continue
    }
    const noise = profile.ranges[name]
    const prior = previous?.get(name)
    // A batch and many separate writes measure different work, even in the same unit.
    const values = past.flatMap((run) => {
      const old = run.get(name)
      return old?.unit === unit && old.n === point.n && old.limit === null
        ? [old.value]
        : []
    })
    if (
      !noise ||
      noise.unit !== unit ||
      noise.n !== point.n ||
      prior?.unit !== unit ||
      prior.n !== point.n ||
      prior.limit !== null ||
      values.length < 5
    ) {
      missing.push(name)
      continue
    }
    const baseline = distribution(values).p50
    const limit = baseline + allowance(values, baseline, noise)
    if (value <= limit) continue
    const item = { ...point, baseline, previous: prior.value, limit }
    if (prior.value > limit) alarms.push(item)
    else watch.push(item)
  }
  return {
    run: current.run,
    at: current.at,
    previousAt: earlier[0]?.at,
    points: [...points.values()],
    compared: earlier.map((r) => r.run),
    alarms,
    watch,
    missing,
  }
}

if (import.meta.main) {
  const profileFile = new URL('./noise.json', import.meta.url)
  if (process.argv[2] === 'calibrate') {
    const profile = calibrate(recent('out/trials'))
    writeFileSync(profileFile, JSON.stringify(profile, null, 2) + '\n')
  } else {
    const profile = JSON.parse(readFileSync(profileFile, 'utf8')) as Profile
    const run = JSON.parse(readFileSync('out/numbers/run.json', 'utf8')) as Run
    const result = judge(run, recent('out/history/runs'), profile)
    writeFileSync('out/judge.json', JSON.stringify(result, null, 2) + '\n')
    console.log(
      `${result.alarms.length} alarms, ${result.watch.length} to repeat, ${result.missing.length} need more history.`,
    )
  }
}
