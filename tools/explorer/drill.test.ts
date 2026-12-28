import { equal, throws } from 'node:assert/strict'
import { test } from 'node:test'
import { confirmDrill } from './report.ts'
import { faults, type Trip } from './walk.ts'

void test('each drill needs its own fault, a fresh Playwright repeat and the same screen after repair', () => {
  equal(faults.length, 7)
  for (const fault of faults) {
    const trial: Trip = {
      engine: 'blood',
      seed: 559,
      screen: 'screen',
      fault,
      path: [0],
      words: ['Edit trip'],
    }
    const replay: Trip = { ...trial, engine: 'playwright' }
    const repair = { ...replay, fault: undefined }
    confirmDrill(fault, trial, replay, repair)
    throws(() => confirmDrill(fault, trial, trial, repair))
    throws(() => confirmDrill(fault, trial, replay, replay))
    throws(() =>
      confirmDrill(fault, trial, replay, { ...repair, screen: 'other' }),
    )
    throws(() => confirmDrill(fault, repair, replay, repair))
  }
})
