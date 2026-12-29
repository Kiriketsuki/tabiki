import { deepStrictEqual, equal, ok, rejects } from 'node:assert/strict'
import { test } from 'node:test'
import { drillSteps, faults } from '../../tools/explorer/walk.ts'
import { notify } from './notify.ts'
import { ticket, type Issue } from './issues.ts'

function sampleDrill(parentError?: Error) {
  const replay = {
    engine: 'playwright',
    stage: 'complete',
    seed: 559,
    trace: '1'.repeat(32),
    screen: 'a'.repeat(16),
    fault: 'missing-name',
  }
  const summary = JSON.stringify({
    seed: 559,
    drills: faults.map((fault) => {
      const words = drillSteps(fault)
      const visit = { ...replay, words, path: words.map((_, i) => i + 3) }
      return {
        trial: { ...visit, engine: 'blood', fault, trace: '2'.repeat(32) },
        replay: { ...visit, fault },
        repaired: { ...visit, fault: undefined, trace: '3'.repeat(32) },
      }
    }),
  })
  const actions: string[] = []
  const list: Issue[] = []
  function github<T>(path: string, method = 'GET', data?: unknown): Promise<T> {
    const result = (value: unknown) => Promise.resolve(value as T)
    if (method === 'GET') {
      if (path.startsWith('issues?')) {
        // Put the old issue on the second page.
        if (path.endsWith('page=1'))
          return result(
            Array.from({ length: 100 }, () => ({ user: null, labels: [] })),
          )
        return result(list)
      }
      if (path.startsWith('labels?')) return result([])
      if (path.startsWith('actions/runs/'))
        return result({
          artifacts: [
            { id: 30, name: 'walk-traces' },
            { id: 31, name: 'walk-pictures' },
          ],
        })
    }
    actions.push(method + ' ' + path)
    if (path === 'labels') return result({})
    if (path === 'issues') {
      const request = data as { labels: string[]; body: string }
      deepStrictEqual(request.labels, ['bug', 'auto-found'])
      ok(request.body.includes('/runs/28/artifacts/30'))
      ok(request.body.includes('/runs/28/artifacts/31'))
      ok(request.body.includes('check-missing-name'))
      ok(request.body.includes('Import sample, Edit trip'))
      list.push({
        number: 7,
        state: 'open',
        labels: [{ name: 'auto-found' }],
        body: request.body,
        user: { login: 'github-actions[bot]', type: 'Bot' },
      })
      return result({ ...list[0], id: 1007 })
    }
    if (path === 'issues/559/sub_issues') {
      deepStrictEqual(data, { sub_issue_id: 1007 })
      if (parentError) return Promise.reject(parentError)
      return result({})
    }
    equal(path, 'issues/7')
    deepStrictEqual(data, { state: 'closed', state_reason: 'completed' })
    list[0].state = 'closed'
    return result(list[0])
  }
  return { summary, github, actions, list }
}

void test('the complete drill creates one issue, links it and closes it across two runs', async () => {
  const { summary, github, actions, list } = sampleDrill()
  await notify('Explore Tabiki', 28, summary, github, '2026-12-27T00:00:00Z')
  await notify('Explore Tabiki', 29, summary, github, '2026-12-28T00:00:00Z')
  deepStrictEqual(actions, [
    'POST labels',
    'POST issues',
    'POST issues/559/sub_issues',
    'PATCH issues/7',
  ])
  equal(list.length, 1)
  equal(list[0].state, 'closed')
})

void test('a failed link names the issue and the parent to check before a retry', async () => {
  const cause = new Error('GitHub request failed with status 503')
  const { summary, github, actions, list } = sampleDrill(cause)
  const report = () =>
    notify('Explore Tabiki', 28, summary, github, '2026-12-27T00:00:00Z')
  await rejects(report, {
    message:
      'Could not link issue #7 to #559. Before you retry, check that #559 is the parent of #7.',
    cause,
  })
  equal(list[0].state, 'open')
  // The Owner checks the link by hand. A retry must not create another issue.
  const before = actions.length
  await report()
  deepStrictEqual(actions.slice(before), ['PATCH issues/7'])
  equal(list.length, 1)
  equal(list[0].state, 'closed')
})

void test('a late run cannot undo a repair, but a new alarm opens the same issue once', async () => {
  const point = { name: 'webkit.save.p95', value: 90, unit: 'ms', limit: 75 }
  const issue: Issue = {
    number: 17,
    state: 'closed',
    closed_at: '2026-12-28T12:00:00Z',
    user: { login: 'github-actions[bot]', type: 'Bot' },
    labels: [{ name: 'auto-found' }],
    body: ticket({
      ...point,
      kind: 'metric',
      run: 23,
      seed: 0,
      trace: 9,
      picture: 10,
    }).body,
  }
  const changes: string[] = []
  function github<T>(path: string, method = 'GET', data?: unknown): Promise<T> {
    const result = (value: unknown) => Promise.resolve(value as T)
    if (path.startsWith('issues?')) return result([issue])
    if (path.startsWith('actions/runs/'))
      return result({
        artifacts: [
          { id: 20, name: 'spans' },
          { id: 21, name: 'page' },
        ],
      })
    changes.push(method + ' ' + path)
    return result({ ...issue, ...(data as object) })
  }
  function report(run: number, started: string) {
    const body = JSON.stringify({
      run,
      at: '2026-12-29T00:00:00Z',
      alarms: [point],
      points: [point],
    })
    return notify('Measure Tabiki', run, body, github, started)
  }
  await report(24, '2026-12-28T11:59:59Z')
  equal(issue.state, 'closed')
  await report(25, '2026-12-28T12:00:01Z')
  await report(26, '2026-12-28T13:00:00Z')
  deepStrictEqual(changes, ['PATCH issues/17'])
  equal(issue.state, 'open')
  ok(issue.body?.includes('/runs/25/artifacts/20'))
})
