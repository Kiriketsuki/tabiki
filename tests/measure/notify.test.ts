import { deepStrictEqual, equal, ok } from 'node:assert/strict'
import { test } from 'node:test'
import { notify } from './notify.ts'
import type { Issue } from './issues.ts'

void test('the complete drill creates one issue, links it and closes it across two runs', async () => {
  const replay = {
    engine: 'playwright',
    stage: 'complete',
    seed: 559,
    path: [3],
    screen: 'a'.repeat(16),
    fault: 'missing-name',
  }
  const summary = JSON.stringify({
    seed: 559,
    planted: {
      trial: { ...replay, engine: 'chromium' },
      replay,
      repaired: { ...replay, fault: undefined },
    },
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
      return result({})
    }
    equal(path, 'issues/7')
    deepStrictEqual(data, { state: 'closed', state_reason: 'completed' })
    list[0].state = 'closed'
    return result(list[0])
  }
  await notify('Explore Tabiki', 28, summary, github)
  await notify('Explore Tabiki', 29, summary, github)
  deepStrictEqual(actions, [
    'POST labels',
    'POST issues',
    'POST issues/559/sub_issues',
    'PATCH issues/7',
  ])
  equal(list.length, 1)
  equal(list[0].state, 'closed')
})
