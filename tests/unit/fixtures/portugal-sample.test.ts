import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseFolder } from '@/lib/trkip-format'

const SAMPLE_DIR = 'tests/fixtures/portugal-sample'
const TRIP_FILE = /\.trkip$/

function readSample(): Map<string, string> {
  return new Map(
    readdirSync(SAMPLE_DIR)
      .filter((name) => TRIP_FILE.test(name))
      .map((name) => [name, readFileSync(join(SAMPLE_DIR, name), 'utf8')]),
  )
}

describe('Portugal sample trip', () => {
  const { data, validation } = parseFolder(readSample())

  it('parses with no errors and no warnings', () => {
    expect(validation.errors).toEqual([])
    expect(validation.warnings).toEqual([])
  })

  it('holds seven days and three bookings', () => {
    expect(data?.days).toHaveLength(7)
    expect(data?.trip.bookings).toHaveLength(3)
  })
})
