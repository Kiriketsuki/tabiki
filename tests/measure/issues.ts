import { ok } from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { checkWords, descriptions } from '../../tools/explorer/walk.ts'

export type Finding = {
  kind: 'walk' | 'metric' | 'drill'
  name: string
  seed: number
  run: number
  trace: number
  picture: number
  screen?: string
  path?: readonly number[]
  words?: readonly string[]
  value?: number
  n?: number
  limit?: number
  unit?: string
}

export type Issue = {
  number: number
  state: 'open' | 'closed'
  closed_at?: string | null
  body: string | null
  user: { login: string; type: string } | null
  labels: { name: string }[]
  pull_request?: unknown
}

const repo = 'https://github.com/Kiriketsuki/tabiki'
export function ticket(f: Finding) {
  ok([f.run, f.trace, f.picture].every((n) => Number.isSafeInteger(n) && n > 0))
  ok(Number.isSafeInteger(f.seed) && f.seed >= 0 && f.seed <= 0xffffffff)
  const run = repo + '/actions/runs/' + f.run
  let title: string,
    symptom: string,
    step: string,
    expected: string,
    key: string
  if (f.kind === 'metric') {
    ok(typeof f.name === 'string' && /^[a-z][a-z0-9.-]{0,47}$/.test(f.name))
    ok(typeof f.unit === 'string' && /^[a-zA-Z%]{1,16}$/.test(f.unit))
    ok(f.n === undefined || (Number.isSafeInteger(f.n) && f.n > 0))
    ok(typeof f.limit === 'number' && Number.isFinite(f.limit) && f.limit >= 0)
    ok(
      typeof f.value === 'number' &&
        Number.isFinite(f.value) &&
        f.value > f.limit,
    )
    key = 'metric/' + f.name + '/' + f.unit
    title = f.name + ' exceeds its limit'
    symptom = `${f.name} reached ${f.value} ${f.unit}.`
    if (f.n !== undefined) symptom += ` Sample count ${f.n}.`
    step =
      'Run **Measure Tabiki** on the same commit. The measurement always follows the fixed sample route.'
    expected = `${f.name} stays at or below ${f.limit} ${f.unit}.`
  } else {
    ok(f.kind === 'walk' || f.kind === 'drill')
    ok(typeof f.name === 'string' && Object.hasOwn(descriptions, f.name))
    ok(typeof f.screen === 'string' && /^[a-f0-9]{16}$/.test(f.screen))
    ok(
      Array.isArray(f.path) &&
        f.path.length <= 16 &&
        f.path.every((v) => Number.isSafeInteger(v) && v >= 0 && v < 10000),
    )
    ok(checkWords(f.words, f.path.length))
    const drill = f.kind === 'drill'
    if (drill) ok(f.name === 'missing-name')
    key = drill ? 'drill/missing-name' : 'walk/' + f.name + '/' + f.screen
    title =
      (drill ? 'Test only. ' : '') +
      descriptions[f.name as keyof typeof descriptions]
    symptom = title + '. Playwright saw the same fault on the same path.'
    step =
      'Run **Explore Tabiki** with this seed' +
      (drill ? ' and the drill' : '') +
      '.\n\n' +
      ['Import sample', ...f.words].join(', ') +
      '.\n\nThe control numbers in order are ' +
      (f.path.join(', ') || 'none') +
      '.'
    expected = 'Playwright can take the same path without this fault.'
  }
  const fingerprint = createHash('sha256').update(key).digest('hex')
  const marker = `<!-- tabiki-loop-v1 ${fingerprint} -->`
  const body = [
    '### Branch off',
    'main',
    '### Describe the bug',
    symptom,
    '### Steps to reproduce',
    step,
    `Seed \`${f.seed}\`. [Run ${f.run}](${run}).`,
    '### Expected behavior',
    expected,
    '### Operating System',
    'Linux',
    '### Additional context',
    `[Trace](${run}/artifacts/${f.trace}) and [Picture](${run}/artifacts/${f.picture}).`,
    f.kind === 'metric'
      ? 'Find each browser in the traces and the pictures folder.'
      : f.kind === 'drill'
        ? 'See the `check-missing-name` and `repaired-missing-name` folders.'
        : 'See the replay folder.',
    'The fingerprint is `' + fingerprint + '`.',
    ...(f.kind === 'metric'
      ? [
          `<!-- tabiki-limit ${f.name} ${f.unit} ${f.limit}${f.n === undefined ? '' : ' ' + f.n} -->`,
        ]
      : []),
    marker,
  ].join('\n\n')
  return { title: '[Bug]: ' + title, body, fingerprint, marker }
}

export function own(issue: Issue) {
  return (
    !issue.pull_request &&
    issue.user?.login === 'github-actions[bot]' &&
    issue.user.type === 'Bot' &&
    Boolean(issue.body?.includes('<!-- tabiki-loop-v1 '))
  )
}

type Decision = {
  action: 'skip' | 'full' | 'create' | 'reopen' | 'close'
  number?: number
}

export function decide(
  issues: Issue[],
  f: Finding,
  repaired = false,
): Decision {
  const { marker } = ticket(f)
  const known = issues.find((i) => own(i) && i.body?.includes(marker))
  if (repaired) {
    return f.kind === 'drill' && known?.state === 'open'
      ? { action: 'close', number: known.number }
      : { action: 'skip' }
  }
  if (known && (known.state === 'open' || f.kind === 'drill'))
    return { action: 'skip' }
  const active = issues.filter(
    (i) =>
      !i.pull_request &&
      i.state === 'open' &&
      (own(i) || i.labels.some((label) => label.name === 'auto-found')),
  )
  if (active.length >= 3) return { action: 'full' }
  return known
    ? { action: 'reopen', number: known.number }
    : { action: 'create' }
}
