import { equal, ok } from 'node:assert/strict'
import {
  appendFileSync,
  copyFileSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import { faults, repeat, samePath, type Engine, type Trip } from './walk.ts'

type Visit = Trip & {
  stage: string
  ms: number
  peakBytes: number
  trace: string
}

function regular(file: string, limit: number) {
  const info = lstatSync(file)
  ok(info.isFile() && info.size > 0 && info.size <= limit)
  return file
}

// A driver can write arbitrary data in its own output directory. Keep only known fields.
export function visit(folder: string, engine: Engine, seed: number): Visit {
  const file = regular(folder + '/visit.json', 4096)
  const data = JSON.parse(readFileSync(file, 'utf8')) as Visit
  const { fault, screen, path, stage, ms, peakBytes, trace } = data
  equal(data.engine, engine)
  equal(data.seed, seed)
  ok(
    [
      'launch',
      'context',
      'sample',
      'file',
      'import',
      'walk',
      'picture',
      'trace',
      'complete',
    ].includes(stage),
  )
  ok([ms, peakBytes].every((n) => Number.isSafeInteger(n) && n > 0))
  ok(typeof trace === 'string' && /^[a-f0-9]{32}$/.test(trace))
  ok(
    Array.isArray(path) &&
      path.length <= 16 &&
      path.every((n) => Number.isSafeInteger(n) && n >= 0 && n < 10000),
  )
  ok(
    typeof screen === 'string' &&
      (/^[a-f0-9]{16}$/.test(screen) ||
        (stage !== 'complete' && screen === '')),
  )
  ok(fault === undefined || faults.includes(fault))
  return { seed, engine, fault, screen, path, ms, peakBytes, stage, trace }
}

function optional(name: string, engine: Engine, seed: number) {
  try {
    return visit('out/visits/' + name, engine, seed)
  } catch {
    return undefined
  }
}

function proof(name: string, replay: Visit) {
  equal(replay.engine, 'playwright')
  equal(replay.stage, 'complete')
  const folder = 'out/visits/' + name + '/'
  mkdirSync('out/proof/' + name, { recursive: true })
  copyFileSync(
    regular(folder + 'page.png', 8_000_000),
    'out/proof/' + name + '/page.png',
  )
  copyFileSync(
    regular(folder + replay.trace + '.jsonl', 1_000_000),
    'out/proof/' + name + '/trace.jsonl',
  )
}

export function comparison(runs: {
  chromium: Visit | null
  blood: Visit | null
  playwright: Visit
}) {
  const base = runs.playwright
  function row(name: string, visit: Visit | null) {
    if (!visit) return `| ${name} | no record | | | | |`
    const { stage, path, ms, peakBytes } = visit
    let note = 'stopped'
    if (stage === 'complete') {
      if (!samePath(visit, base) || visit.fault !== base.fault)
        note = 'different path'
      else
        note = `${Math.round((100 * ms) / base.ms)}% / ${Math.round((100 * peakBytes) / base.peakBytes)}%`
    }
    return `| ${name} | ${stage} | ${path.length} | ${ms} | ${(peakBytes / 1048576).toFixed(1)} | ${note} |`
  }
  return [
    '## Time and memory on one walk',
    '| Driver | Stage | Steps | Time (ms) | Peak (MiB) | Share of Playwright time / memory |',
    '| --- | --- | ---: | ---: | ---: | --- |',
    row('Bloodwright with Chromium', runs.chromium),
    row('Bloodwright with Blood Browser', runs.blood),
    row('Playwright', base),
    '',
  ].join('\n')
}

if (import.meta.main) {
  const seed = Number(process.argv[2])
  const first = optional('chromium', 'chromium', seed)
  const blood = optional('blood', 'blood', seed)
  const plain = visit('out/visits/playwright', 'playwright', seed)
  const replay = visit('out/visits/replay', 'playwright', seed)
  equal(plain.stage, 'complete')
  proof('replay', replay)
  const runs = {
    chromium: first ?? null,
    blood: blood ?? null,
    playwright: plain,
  }
  const table = comparison(runs)
  console.log(table)
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, table)
  const source = Object.values(runs).find(
    (r) => r?.stage === 'complete' && repeat(r, replay),
  )
  const drill = process.argv[3] === 'plant'
  let planted
  if (drill) {
    const trial = optional('plant', 'chromium', seed)
    const check = visit('out/visits/check', 'playwright', seed)
    const repaired = visit('out/visits/repaired', 'playwright', seed)
    const found =
      trial?.stage === 'complete'
        ? trial
        : visit('out/visits/fallback', 'playwright', seed)
    // Log only the checked records, even if we refuse to publish the proof.
    console.log(JSON.stringify({ found, check, repaired }))
    equal(found.stage, 'complete')
    equal(check.fault, 'missing-name')
    equal(check.path.length, 1)
    ok(repeat(found, check), 'Playwright did not repeat the fault')
    proof('check', check)
    proof('repaired', repaired)
    ok(
      !repaired.fault && samePath(found, repaired),
      'The same screen still has a fault',
    )
    planted = { trial: found, replay: check, repaired }
  }
  const result = {
    seed,
    runs,
    replay,
    confirmedBy: source?.engine ?? null,
    planted,
  }
  writeFileSync(
    'out/proof/summary.json',
    JSON.stringify(result, null, 2) + '\n',
  )
  console.log(JSON.stringify(result))
}
