import { equal, throws } from 'node:assert/strict'
import { test } from 'node:test'
import { tripState } from './drill.ts'
import { confirmDrill } from './report.ts'
import { faults, type Trip } from './walk.ts'

void test('the walk waits for all 31 rows with either one batch or 31 separate route writes', async () => {
  const key = Symbol('db')
  let n = 31
  const db = {
    execute(sql: string) {
      equal(sql, 'SELECT COUNT(*) AS n FROM routes')
      return Promise.resolve([{ n }])
    },
  }
  function check(saves: number) {
    const frame = {
      location: { hostname: '127.0.0.1' },
      document: {
        querySelector: () => ({
          __vue_app__: { _context: { provides: { [key]: db } } },
        }),
      },
      finishedSpans: Array.from({ length: saves }, () => ({ name: 'save' })),
    }
    return tripState(
      'routes',
      frame as unknown as Parameters<typeof tripState>[1],
    )
  }
  equal(await check(1), false)
  equal(await check(2), true)
  equal(await check(32), true)
  n = 30
  equal(await check(2), false)
  equal(await check(32), false)
})

void test('each drill needs its own fault, a fresh Playwright repeat and the same screen after repair', () => {
  equal(faults.length, 7)
  for (const fault of faults) {
    const words = ['Edit trip']
    if (fault === 'slow-step') words.push('Continue')
    if (fault === 'early-save' || fault === 'lost-words')
      words.push('Type words')
    const trial: Trip = {
      engine: 'blood',
      seed: 559,
      screen: 'screen',
      fault,
      path: words.map((_, i) => i),
      words,
    }
    const replay: Trip = { ...trial, engine: 'playwright' }
    const repair = { ...replay, fault: undefined }
    confirmDrill(fault, trial, replay, repair)
    if (words.length === 2) {
      const short = { words: ['Edit trip'], path: [0] }
      throws(() =>
        confirmDrill(
          fault,
          { ...trial, ...short },
          { ...replay, ...short },
          { ...repair, ...short },
        ),
      )
    }
    throws(() => confirmDrill(fault, trial, trial, repair))
    throws(() => confirmDrill(fault, trial, replay, replay))
    throws(() =>
      confirmDrill(fault, trial, replay, { ...repair, screen: 'other' }),
    )
    throws(() => confirmDrill(fault, repair, replay, repair))
  }
})
