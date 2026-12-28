import { equal, ok } from 'node:assert/strict'
import {
  repeat,
  samePath,
  type Engine,
  type Trip,
} from '../../tools/explorer/walk.ts'
import { own, ticket, type Finding, type Issue } from './issues.ts'

type Proof = Pick<Finding, 'run' | 'trace' | 'picture'>
type Visit = Trip & { stage: string }
type Summary = {
  seed: number
  confirmedBy: Engine | null
  replay: Visit
  runs: Partial<Record<Engine, Visit | null>>
  planted?: { trial: Visit; replay: Visit; repaired: Visit }
}

export function walk(data: Summary, proof: Proof): Finding | undefined {
  const { planted, confirmedBy, seed } = data
  if (!planted && !confirmedBy) return
  const first = planted?.trial ?? (confirmedBy && data.runs[confirmedBy])
  const replay = planted?.replay ?? data.replay
  ok(first?.stage === 'complete' && replay.stage === 'complete')
  ok(replay.fault && repeat(first, replay) && replay.seed === seed)
  if (planted) {
    const { repaired } = planted
    equal(replay.fault, 'missing-name')
    ok(
      repaired.stage === 'complete' &&
        !repaired.fault &&
        samePath(first, repaired),
    )
  }
  return {
    ...proof,
    seed,
    kind: planted ? 'drill' : 'walk',
    name: replay.fault,
    screen: replay.screen,
    path: replay.path,
  }
}

type Point = { name: string; unit: string; value: number; limit: number | null }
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
      /<!-- tabiki-limit ([a-z][a-z0-9.-]{0,47}) ([a-zA-Z%]{1,16}) ([0-9.e+-]{1,30}) -->/.exec(
        issue.body,
      )
    if (!match) continue
    const point = result.points.find(
      (p) => p.name === match[1] && p.unit === match[2],
    )
    const limit = Number(match[3])
    if (point && limit >= 0 && point.value > limit)
      add({ ...point, limit }, issue.body)
  }
  return [...findings.values()]
}
