// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { FullTrip } from '@/domains/trip/models/persisted'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { ShareRepository } from '@/domains/sharing/repositories/ShareRepository'
import { device } from '@test/helpers/backup-device'
import {
  Sequence,
  tableInMemory,
  TRIP,
  type TripTable,
} from '@test/helpers/two-windows'

// Random things in two windows, with each wait in any order. The rules are in
// `two-windows.ts`. To see one sequence again, put its seed into `SEEDS`.

const SEEDS = { first: 1, count: 4000 }
const SEEDS_ON_DATABASE = { first: 1, count: 60 }

const tripOf = (edit: number) => ({
  id: TRIP,
  format_version: '1.0',
  name: `Edit ${edit}`,
  start_date: '2027-05-01',
  end_date: '2027-05-02',
  home_currency: 'EUR',
  status: 'planning' as const,
  body: '',
  created_at: '',
  updated_at: '',
})

const BOOKING = {
  id: 'hotel',
  trip_id: TRIP,
  type: 'hotel' as const,
  name: 'Hotel',
  confirmation_code: 'EXAMPLE1',
}

const makeTrip = (edit: number) =>
  ({
    trip: { ...tripOf(edit), slug: TRIP },
    destinations: [],
    days: [],
    items: [],
    tags: [],
    bookings: [{ ...BOOKING, details: {} }],
    booking_links: [],
  }) as unknown as FullTrip

async function tableOnDatabase(): Promise<TripTable> {
  const { db, sql } = await device()
  return {
    table: new ShareRepository(db),
    read: () => new TripRepository(db).findWithEverything(TRIP),
    edit(edit) {
      const trip = tripOf(edit)
      const columns = Object.keys(trip)
      sql
        .prepare(
          `INSERT INTO trips (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})
           ON CONFLICT (id) DO UPDATE SET name = excluded.name`,
        )
        .run(...Object.values(trip))
      sql
        .prepare(
          `INSERT OR IGNORE INTO bookings (id, trip_id, type, name, confirmation_code, created_at, updated_at) VALUES (?, ?, ?, ?, ?, '', '')`,
        )
        .run(...Object.values(BOOKING))
      return Promise.resolve()
    },
  }
}

/** Runs all seeds and prints the seed and the steps of the first one that fails. */
async function runAll(
  { first, count }: typeof SEEDS,
  newTable: () => TripTable | Promise<TripTable>,
): Promise<string> {
  let all = ''
  for (let seed = first; seed < first + count; seed += 1) {
    const sequence = new Sequence(seed, await newTable())
    const broken = await sequence.run()
    const steps = sequence.steps.join('\n')
    if (broken) throw new Error(`Seed ${seed}: ${broken}\n${steps}`)
    all += steps
  }
  return all
}

describe('two windows, in any order', () => {
  it('never give the group more than the last tap', async () => {
    const steps = await runAll(SEEDS, () => tableInMemory(makeTrip))
    // The sequences are worth something only when all of this happens often.
    const count = (step: RegExp) => steps.match(step)?.length ?? 0
    expect(count(/server takes live 1/g)).toBeGreaterThan(1000)
    expect(count(/server takes live [2-9]/g)).toBeGreaterThan(300)
    expect(count(/server refuses/g)).toBeGreaterThan(100)
    expect(count(/server takes stopped 1\n/g)).toBeGreaterThan(20)
    expect(count(/server takes stopped/g)).toBeGreaterThan(500)
  }, 60_000)

  it('keep the promise also on the real database', async () => {
    const steps = await runAll(SEEDS_ON_DATABASE, tableOnDatabase)
    expect(steps).toContain('server takes live 2')
  }, 60_000)
})
