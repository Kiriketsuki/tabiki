import { equal, ok } from 'node:assert/strict'
import { confirmDrill } from '../../tools/explorer/report.ts'
import {
  checkWords,
  faults,
  repeat,
  type Engine,
  type Trip,
} from '../../tools/explorer/walk.ts'
import { own, ticket, type Finding, type Issue } from './issues.ts'

type Proof = Pick<Finding, 'run' | 'trace' | 'picture'>
type Visit = Trip & { stage: string; trace: string }
export type Drill = { trial: Visit; replay: Visit; repaired: Visit }
type Summary = {
  seed: number
  confirmedBy: Engine | null
  replay: Visit
  runs: Partial<Record<Engine, Visit | null>>
  drills: Drill[]
}

export function walk(data: Summary, proof: Proof): Finding | undefined {
  const { drills, confirmedBy, seed } = data
  ok(Array.isArray(drills))
  function check(...visits: Visit[]) {
    for (const v of visits) {
      equal(v.stage, 'complete')
      equal(v.seed, seed)
      ok(['chromium', 'blood', 'playwright'].includes(v.engine))
      ok(typeof v.trace === 'string' && /^[a-f0-9]{32}$/.test(v.trace))
      ok(typeof v.screen === 'string' && /^[a-f0-9]{16}$/.test(v.screen))
      ok(
        Array.isArray(v.path) &&
          v.path.length <= 16 &&
          v.path.every(
            (id) => Number.isSafeInteger(id) && id >= 0 && id < 10000,
          ) &&
          checkWords(v.words, v.path.length),
      )
    }
    equal(new Set(visits.map((v) => v.trace)).size, visits.length)
  }
  let replay: Visit
  if (drills.length) {
    equal(drills.length, faults.length)
    for (const fault of faults) {
      const entry = drills.find((d) => d.trial.fault === fault)
      ok(entry)
      check(entry.trial, entry.replay, entry.repaired)
      confirmDrill(fault, entry.trial, entry.replay, entry.repaired)
    }
    // The drill exercises one issue from creation through closure, even with seven checks.
    replay = drills.find((d) => d.trial.fault === 'missing-name')!.replay
  } else {
    if (confirmedBy === null) return
    const first = data.runs[confirmedBy]
    ok(first && first.engine === confirmedBy)
    replay = data.replay
    check(first, replay)
    ok(repeat(first, replay))
  }
  ok(replay.fault && faults.includes(replay.fault))
  return {
    ...proof,
    seed,
    kind: drills.length ? 'drill' : 'walk',
    name: replay.fault,
    screen: replay.screen,
    path: replay.path,
    words: replay.words,
  }
}

type Point = {
  name: string
  unit: string
  value: number
  limit: number | null
  n?: number
}
type Judgment = {
  run: number
  at: string
  previousAt?: string
  alarms: Point[]
  points: Point[]
}

export function numbers(result: Judgment, proof: Proof, issues: Issue[]) {
  equal(result.run, proof.run)
  const findings = new Map<string, Finding>()
  function add(point: Point, requiredMarker?: string) {
    const { name, value, unit, limit } = point
    ok(limit !== null)
    // Zero selects the fixed route. Random seeds apply only to the explorer.
    const f: Finding = {
      ...proof,
      kind: 'metric',
      name,
      value,
      unit,
      limit,
      n: point.n,
      seed: 0,
    }
    const { marker } = ticket(f)
    if (!requiredMarker || requiredMarker.includes(marker))
      findings.set(marker, f)
  }
  for (const alarm of result.alarms) add(alarm)
  for (const issue of issues) {
    if (
      !own(issue) ||
      issue.state !== 'closed' ||
      !issue.body ||
      !issue.closed_at
    )
      continue
    // Only the first run after a repair checks the old limit. Later alarms need two runs again.
    const closed = Date.parse(issue.closed_at)
    const previous = result.previousAt ? Date.parse(result.previousAt) : 0
    if (!(previous < closed && closed <= Date.parse(result.at))) continue
    const match =
      /<!-- tabiki-limit ([a-z][a-z0-9.-]{0,47}) ([a-zA-Z%]{1,16}) ([0-9.e+-]{1,30})(?: (\d{1,16}))? -->/.exec(
        issue.body,
      )
    if (!match) continue
    const n = match[4] === undefined ? undefined : Number(match[4])
    const point = result.points.find(
      (p) => p.name === match[1] && p.unit === match[2] && p.n === n,
    )
    const limit = Number(match[3])
    if (point && limit >= 0 && point.value > limit)
      add({ ...point, limit }, issue.body)
  }
  return [...findings.values()]
}
