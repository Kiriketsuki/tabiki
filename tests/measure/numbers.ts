import { ok } from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const steps = [
  'start',
  'database.open',
  'import',
  'save',
  'map.ready',
  'flight.ready',
] as const
export const browsers = ['chromium', 'firefox', 'webkit'] as const
type Step = (typeof steps)[number]

type Attempt = {
  sample: boolean
  retry: number
  passed: boolean
  spans: { name: string; ms: number; error: boolean }[]
}

export type Extra = {
  name: string
  value: number
  unit: string
  limit: number | null
}

export type Run = {
  run: number
  attempt: number
  sha: string
  at: string
  browsers: Record<(typeof browsers)[number], ReturnType<typeof fromFolder>>
  extra: Extra[]
}

export function distribution(values: number[]) {
  const n = values.length
  ok(
    n && values.every((v) => Number.isFinite(v) && v >= 0),
    'Missing or invalid times',
  )
  const sorted = [...values].sort((a, b) => a - b)
  const p50 = (sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2
  const p95 = sorted[Math.ceil(0.95 * n) - 1]
  return { p50, p95, n }
}

export function summarize(attempts: Attempt[]) {
  const tests = attempts.filter((a) => a.retry === 0).length
  const retried = attempts.filter((a) => a.retry === 1).length
  ok(tests && retried <= tests)
  const times = {} as Record<Step, ReturnType<typeof distribution>>
  const samples = attempts.filter((a) => a.sample && a.passed)
  for (const step of steps) {
    times[step] = distribution(
      samples.flatMap(({ spans }) => {
        const valid = spans.filter((s) => !s.error && s.name === step)
        ok(valid.length, 'A sample is missing ' + step)
        return valid.map((s) => s.ms)
      }),
    )
  }
  return { tests, retried, retryRate: retried / tests, steps: times }
}

export function readExtra(output: string): Extra {
  const line = output.trim()
  ok(!/[\n\r]/.test(line))
  const data: unknown = JSON.parse(line)
  ok(data && typeof data === 'object')
  const { name, value, unit, limit } = data as Partial<Extra>
  ok(typeof name === 'string' && /^[a-z][a-z0-9.-]{0,47}$/.test(name))
  ok(typeof unit === 'string' && /^[a-zA-Z%]{1,16}$/.test(unit))
  ok(typeof value === 'number' && Number.isFinite(value) && value >= 0)
  ok(
    limit === null ||
      (typeof limit === 'number' && Number.isFinite(limit) && limit >= 0),
  )
  return { name, value, unit, limit }
}

export function extraLines(file: string, output: string) {
  if (file === 'packages.ts' && output === '') return []
  return [readExtra(output)]
}

export function offlineBytes(folder: string) {
  const bytes = Number(readFileSync(join(folder, 'offline.txt'), 'utf8'))
  ok(Number.isSafeInteger(bytes) && bytes > 0)
  return bytes
}

function fromFolder(folder: string) {
  const attempts = readdirSync(folder).filter((name) =>
    name.endsWith('.attempt.json'),
  )
  const data = summarize(
    attempts.map((file) => {
      const meta = JSON.parse(readFileSync(join(folder, file), 'utf8')) as Omit<
        Attempt,
        'spans'
      >
      const spans = readFileSync(
        join(folder, file.replace('.attempt.json', '.jsonl')),
        'utf8',
      )
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Attempt['spans'][number])
      return { ...meta, spans }
    }),
  )
  return { ...data, offlineBytes: offlineBytes(folder) }
}

if (import.meta.main) {
  const extra = readdirSync('tests/measure/extra')
    .filter((f) => f.endsWith('.ts'))
    .sort()
    .flatMap((file) =>
      extraLines(
        file,
        execFileSync(process.execPath, [join('tests/measure/extra', file)], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'inherit'],
          maxBuffer: 4096,
          timeout: 60_000,
        }),
      ),
    )
  ok(
    new Set(extra.map((e) => e.name)).size === extra.length,
    'Duplicate measure',
  )
  const data = {} as Run['browsers']
  for (const name of browsers) data[name] = fromFolder(join('out/spans', name))
  const run: Run = {
    run: Number(process.env.GITHUB_RUN_ID),
    attempt: Number(process.env.GITHUB_RUN_ATTEMPT),
    sha: process.env.GITHUB_SHA ?? '',
    at: new Date().toISOString(),
    browsers: data,
    extra,
  }
  ok(
    Number.isSafeInteger(run.run) &&
      Number.isSafeInteger(run.attempt) &&
      /^[a-f0-9]{40}$/.test(run.sha),
  )
  mkdirSync('out/numbers', { recursive: true })
  writeFileSync('out/numbers/run.json', JSON.stringify(run, null, 2) + '\n')
}
