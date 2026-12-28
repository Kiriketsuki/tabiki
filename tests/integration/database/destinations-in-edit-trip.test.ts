// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { changeTrip } from '@/domains/itinerary/services/change-trip'
import {
  changesOf,
  toDraft,
  type DestinationDraft,
} from '@/domains/trip/destination-drafts'
import { DayRepository } from '@/domains/trip/repositories/DayRepository'
import { DestinationRepository } from '@/domains/trip/repositories/DestinationRepository'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { openAppDatabase, type AppDatabase } from '@test/helpers/app-database'
import { saveFullSampleTrip, TRIP } from '@test/helpers/full-sample-trip'

let app: AppDatabase
beforeEach(async () => {
  app = await openAppDatabase()
  await saveFullSampleTrip(app.db)
})
afterEach(() => vi.unstubAllGlobals())

const saved = () => new DestinationRepository(app.db).findByTripId(TRIP)
const load = async () => (await new TripRepository(app.db).findById(TRIP))!

/** Saves the form after `edit`. */
async function save(
  edit: (drafts: readonly DestinationDraft[]) => readonly DestinationDraft[],
  meanwhile = async () => {},
): Promise<void> {
  const before = (await saved()).map(toDraft)
  const trip = await load()
  await meanwhile()
  await changeTrip(app.db, trip, trip, 0, {
    destinations: changesOf(before, edit(before)),
  })
}

it('a new name keeps every other field, also the ones that the form hides', async () => {
  const [first, ...others] = await saved()
  await save(([one, ...rest]) => [{ ...one, name: 'Lisboa' }, ...rest])
  expect(await saved()).toEqual([{ ...first, name: 'Lisboa' }, ...others])
})

it('the cities of each day follow the new name, and the rest of a day stays', async () => {
  const days = new DayRepository(app.db)
  const before = await days.findByTripId(TRIP)
  expect(before.flatMap(({ cities = [] }) => cities)).toContain('Lisbon')
  await save(([one, ...rest]) => [{ ...one, name: 'Lisboa' }, ...rest])
  expect(await days.findByTripId(TRIP)).toEqual(
    before.map((day) => ({
      ...day,
      cities: day.cities?.map((city) => (city === 'Lisbon' ? 'Lisboa' : city)),
    })),
  )
})

it('a new destination comes last, with or without a place', async () => {
  const before = await saved()
  const faro = { key: 'a', name: 'Faro', country: 'Portugal', place: '37, -8' }
  const sagres = { key: 'b', name: 'Sagres', country: '', place: '' }
  await save((drafts) => [...drafts, faro, sagres])
  const after = await saved()
  expect(after.slice(0, before.length)).toEqual(before)
  const added = after.slice(before.length)
  expect(added).toMatchObject([
    { name: 'Faro', country: 'Portugal', lat: 37, lng: -8 },
    { name: 'Sagres' },
  ])
  expect(added[1].lat).toBeUndefined()
})

it('removes only the destination that the person removed', async () => {
  const [, ...others] = await saved()
  await save(([, ...rest]) => rest)
  expect(await saved()).toEqual(others)
})

it('keeps a destination that another window added', async () => {
  const count = (await saved()).length
  await save(
    ([one, ...rest]) => [{ ...one, name: 'Lisboa' }, ...rest],
    () =>
      app.db
        .execute(
          `INSERT INTO destinations (id, trip_id, name, lat, lng, sort_order)
           VALUES ('evora', ?, 'Évora', 38.57, -7.91, 99)`,
          [TRIP],
        )
        .then(() => undefined),
  )
  const names = (await saved()).map(({ name }) => name)
  expect(names).toHaveLength(count + 1)
  expect(names).toEqual(expect.arrayContaining(['Lisboa', 'Évora']))
})
