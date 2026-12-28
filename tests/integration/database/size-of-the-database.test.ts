// @vitest-environment node
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { ImportService } from '@/domains/trip-data/services/import-service'
import { device } from '@test/helpers/backup-device'

const SAMPLE = 'tests/fixtures/portugal-sample'
const TRIPS = 50
const MEGABYTE = 1024 * 1024
/** Google saves nothing of an app above 25 MB, so this leaves much room. */
const LARGEST = 10 * MEGABYTE

const folder = mkdtempSync(join(tmpdir(), 'tabiki-size-'))
afterAll(() => rmSync(folder, { recursive: true, force: true }))

/** The files of the sample trip with another name. */
const tripFiles = (number: number) =>
  new Map(
    readdirSync(SAMPLE)
      .filter((name) => name.endsWith('.trkip'))
      .map((name) => [
        name,
        readFileSync(join(SAMPLE, name), 'utf8').replaceAll(
          'portugal-sample',
          `portugal-sample-${number}`,
        ),
      ]),
  )

describe('The copy of an Android phone', () => {
  it(`has room for ${TRIPS} trips`, async () => {
    const path = join(folder, 'tabiki.db')
    const { db, sql } = await device({ path })
    for (let number = 1; number <= TRIPS; number++) {
      const result = await new ImportService(
        db,
        () => Promise.resolve(null),
        () => Promise.resolve(false),
      ).importTrip(tripFiles(number))
      expect(result.status).toBe('success')
    }
    const [{ stops }] = await db.execute('SELECT count(*) AS stops FROM items')
    sql.close()
    const { size } = statSync(path)
    console.log(
      `${Number(stops)} stops need ${(size / MEGABYTE).toFixed(1)} MB`,
    )
    expect(stops).toBe(TRIPS * 40)
    expect(size).toBeLessThan(LARGEST)
  }, 60_000)
})
