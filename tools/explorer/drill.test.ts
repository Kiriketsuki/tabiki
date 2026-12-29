import { equal, throws } from 'node:assert/strict'
import { test } from 'node:test'
import { confirmDrill } from './report.ts'
import { faults, type Trip } from './walk.ts'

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
