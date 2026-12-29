import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('Issue 638: map bundle loading', () => {
  it('keeps maplibre-gl out of TripMapSurface static imports', () => {
    const source = readFileSync(
      'src/domains/map/components/TripMapSurface.vue',
      'utf8',
    )
    const valueImports = source
      .split('\n')
      .filter((line) =>
        /^\s*import\s+(?!type\b).*['"]maplibre-gl['"]/.test(line),
      )
    expect(valueImports).toEqual([])
  })
})
