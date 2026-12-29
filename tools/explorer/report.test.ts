import { deepStrictEqual, match, throws } from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { test } from 'node:test'
import { comparison, visit } from './report.ts'

void test('a driver can supply only a bounded record for the requested seed', () => {
  const sample = {
    engine: 'chromium',
    seed: 559,
    fault: 'dead-end',
    screen: '0'.repeat(16),
    path: [3, 7],
    words: ['Edit trip', 'Type words'],
    ms: 4500,
    peakBytes: 128000000,
    stage: 'complete',
    trace: 'a'.repeat(32),
  }
  const folder = 'out/driver-test'
  mkdirSync(folder, { recursive: true })
  const read = (fields: object) => {
    writeFileSync(
      folder + '/visit.json',
      JSON.stringify({ ...sample, ...fields }),
    )
    return visit(folder, 'chromium', 559)
  }
  deepStrictEqual(read({ extra: 'drop this field' }), sample)
  const plain = { ...read({}), engine: 'playwright' as const }
  const table = comparison({
    chromium: read({ ms: 2250 }),
    blood: read({ stage: 'file' }),
    playwright: plain,
  })
  match(table, /Chromium .+ 50%/)
  match(table, /Blood Browser .+ stopped/)
  match(table, /Edit trip, Type words/)
  match(table, /no way on/)
  match(
    comparison({
      chromium: null,
      blood: null,
      playwright: { ...plain, fault: undefined },
    }),
    /2 steps, no fault/,
  )
  match(
    comparison({
      chromium: read({ path: [1, 2] }),
      blood: null,
      playwright: plain,
    }),
    /different path/,
  )
  throws(() => read({ engine: 'playwright' }))
  throws(() => read({ seed: 9 }))
  throws(() => read({ trace: '../outside' }))
  throws(() => read({ path: [1, 'link'] }))
  throws(() => read({ words: ['Edit trip'] }))
  throws(() => read({ words: ['Edit trip', '[open](https://example.org)'] }))
  throws(() => read({ path: Array.from({ length: 17 }, () => 0) }))
  throws(() => read({ fault: 'another kind' }))
  throws(() => read({ ms: -1 }))
  throws(() => read({ extra: 'a'.repeat(4096) }))
})
