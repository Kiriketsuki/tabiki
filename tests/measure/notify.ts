import { equal, ok } from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { decide, own, ticket, type Finding, type Issue } from './issues.ts'
import { numbers, walk } from './evidence.ts'

const repo = 'Kiriketsuki/tabiki'
async function github<T>(
  path: string,
  method = 'GET',
  data?: unknown,
): Promise<T> {
  const response = await fetch(
    'https://api.github.com/repos/' + repo + '/' + path,
    {
      method,
      redirect: 'error',
      signal: AbortSignal.timeout(20_000),
      headers: {
        Authorization: 'Bearer ' + process.env.GH_TOKEN,
        'Content-Type': 'application/json',
      },
      body: data ? JSON.stringify(data) : undefined,
    },
  )
  ok(response.ok, 'GitHub request failed with status ' + response.status)
  return (await response.json()) as T
}

export async function notify(
  name: string,
  run: number,
  raw: string,
  api: typeof github,
  createdAt: string,
) {
  const created = Date.parse(createdAt)
  ok(Number.isFinite(created))
  ok(name === 'Measure Tabiki' || name === 'Explore Tabiki')
  ok(Number.isSafeInteger(run) && run > 0)
  ok(raw.length < 256_000)
  const issues: Issue[] = []
  for (let page = 1; ; page++) {
    const batch = await api<Issue[]>(
      'issues?state=all&sort=created&direction=asc&per_page=100&page=' + page,
    )
    issues.push(
      ...batch.filter(
        (i) => own(i) || i.labels.some((l) => l.name === 'auto-found'),
      ),
    )
    if (batch.length < 100) break
  }

  type Artifact = { id: number; name: string; expired: boolean }
  const { artifacts } = await api<{ artifacts: Artifact[] }>(
    'actions/runs/' + run + '/artifacts',
  )
  function artifact(label: string) {
    const file = artifacts.find((f) => !f.expired && f.name === label)
    ok(file)
    return file.id
  }

  function read<T>(): T {
    return JSON.parse(raw) as T
  }

  async function apply(finding: Finding, repaired = false) {
    const { action, number } = decide(issues, finding, repaired)
    const { title, body, fingerprint } = ticket(finding)
    if (action === 'reopen') {
      const closed = issues.find((i) => i.number === number)?.closed_at
      // A delayed job or a retry of an old commit cannot check a later repair.
      if (!closed || !(Date.parse(closed) < created)) {
        console.log('skip old run', fingerprint)
        return 'skip'
      }
    }
    console.log(action, fingerprint)
    if (action === 'skip' || action === 'full') return action
    if (action === 'create') {
      const labels = await api<{ name: string }[]>('labels?per_page=100')
      if (!labels.some((l) => l.name === 'auto-found'))
        await api('labels', 'POST', {
          name: 'auto-found',
          color: 'b65c11',
          description: 'A test repeated this fault on the sample trip.',
        })
      const made = await api<Issue & { id: number }>('issues', 'POST', {
        title,
        body,
        labels: ['bug', 'auto-found'],
      })
      ok(own(made))
      issues.push(made)
      console.log('Opened issue', made.number)
      try {
        await api('issues/559/sub_issues', 'POST', { sub_issue_id: made.id })
      } catch (cause) {
        throw new Error(
          `Could not link issue #${made.number} to #559. Before you retry, check that #559 is the parent of #${made.number}.`,
          { cause },
        )
      }
    } else {
      const issue = issues.find((i) => i.number === number)
      ok(issue && own(issue) && issue.body?.includes(ticket(finding).marker))
      const change =
        action === 'close'
          ? { state: 'closed', state_reason: 'completed' }
          : { state: 'open', state_reason: 'reopened', body }
      const updated = await api<Issue>(
        'issues/' + issue.number,
        'PATCH',
        change,
      )
      equal(updated.state, change.state)
      Object.assign(issue, updated)
      console.log(action, 'issue', issue.number)
    }
    return action
  }

  if (name === 'Measure Tabiki') {
    const proof = { run, trace: artifact('spans'), picture: artifact('page') }
    const findings = numbers(read(), proof, issues)
    for (const f of findings) await apply(f)
  } else {
    equal(name, 'Explore Tabiki')
    const proof = {
      run,
      trace: artifact('walk-traces'),
      picture: artifact('walk-pictures'),
    }
    const f = walk(read(), proof)
    if (f) {
      const action = await apply(f)
      if (f.kind === 'drill' && action !== 'full') {
        equal(await apply(f), 'skip')
        await apply(f, true)
        equal(await apply(f), 'skip')
      }
    }
  }
}

if (import.meta.main) {
  ok(
    process.env.GITHUB_ACTIONS === 'true' &&
      process.env.GITHUB_REPOSITORY === repo,
  )
  ok(
    process.env.GITHUB_REF === 'refs/heads/main' &&
      process.env.GITHUB_EVENT_NAME === 'workflow_run',
  )
  ok(
    process.env.GH_TOKEN &&
      process.env.PROOF_WORKFLOW &&
      process.env.PROOF_CREATED,
  )
  const name = process.env.PROOF_WORKFLOW
  const file = name === 'Measure Tabiki' ? 'judge.json' : 'summary.json'
  await notify(
    name,
    Number(process.env.PROOF_RUN),
    readFileSync('out/inbox/' + file, 'utf8'),
    github,
    process.env.PROOF_CREATED,
  )
}
