// @vitest-environment node
import { createPinia, setActivePinia } from 'pinia'
import { createApp } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SqliteAdapterRow } from '@/shared/db/SqliteAdapter'
import { BookingService } from '@/domains/booking/services/BookingService'
import { useItemCrud } from '@/domains/itinerary/composables/use-item-crud'
import { useItemForm } from '@/domains/itinerary/composables/useItemForm'
import { ItemRepository } from '@/domains/itinerary/repositories/ItemRepository'
import { changeTrip } from '@/domains/itinerary/services/change-trip'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import { openAppDatabase, type AppDatabase } from '@test/helpers/app-database'
import { saveFullSampleTrip, TRIP } from '@test/helpers/full-sample-trip'

// An edit changes only what the person changed. Each test compares whole rows of
// the real database, so a field that the form does not know counts too.

const STOP = 'lunch-market'
const BOOKING = 'sample-hotel-lisbon'
const EXTRA = '{"skipped":true,"fixed":true,"weather":{"plan_b":"indoors"}}'

type Form = ReturnType<typeof useItemForm>

describe('An edit of one field', () => {
  let app: AppDatabase
  let crud: ReturnType<typeof useItemCrud>

  const read = async (table: string, id: string): Promise<SqliteAdapterRow> => {
    const [row] = await app.db.execute(`SELECT * FROM ${table} WHERE id = ?`, [
      id,
    ])
    return row
  }
  const readLinks = () =>
    app.db.execute('SELECT * FROM booking_item_links ORDER BY 1, 2')

  /** The same steps as the window of a stop: the form, and then the save. */
  const editStop = async (change: (form: Form) => void): Promise<void> => {
    const stop = await new ItemRepository(app.db).findById(STOP)
    const form = useItemForm(stop!)
    change(form)
    await crud.updateItem({ id: STOP, ...form.toChanges() })
  }

  beforeEach(async () => {
    app = await openAppDatabase()
    await saveFullSampleTrip(app.db)
    await app.db.execute(
      `UPDATE items SET location_address = 'Rua do Exemplo 1', location_place_id = 'made-up-place',
         booked = NULL, extra_fields = ? WHERE id = ?`,
      [EXTRA, STOP],
    )
    await app.db.execute('INSERT INTO booking_item_links VALUES (?, ?)', [
      BOOKING,
      STOP,
    ])
    const vue = createApp({})
    vue.use(createPinia())
    vue.provide(DB_KEY, app.db)
    crud = vue.runWithContext(() => {
      setActivePinia(vue.config.globalProperties.$pinia)
      return useItemCrud()
    })
  })

  afterEach(() => vi.unstubAllGlobals())

  it.each<[string, (form: Form) => void, SqliteAdapterRow]>([
    [
      'name',
      (form) => (form.name.value = 'Late lunch'),
      { name: 'Late lunch' },
    ],
    ['theme', (form) => (form.category.value = 'food'), { category: 'food' }],
    ['booked', (form) => (form.booked.value = true), { booked: 1 }],
    [
      'price',
      (form) => (form.costAmount.value = 25),
      { cost_amount: 2500, cost_currency: 'EUR' },
    ],
    [
      'end',
      (form) => (form.timeEnd.value = '14:00'),
      { time_end: '14:00', duration: 105 },
    ],
    [
      'notes',
      (form) => (form.notes.value = 'Ask for a table outside'),
      {
        extra_fields: EXTRA.replace(
          /}$/,
          ',"notes":"Ask for a table outside"}',
        ),
      },
    ],
  ])('of a stop keeps the rest of it: %s', async (_name, change, changed) => {
    const before = await read('items', STOP)
    const links = await readLinks()
    await editStop(change)

    expect(await read('items', STOP)).toEqual({ ...before, ...changed })
    expect(await readLinks()).toEqual(links)
  })

  it('of a stop keeps the rest of it when the stop moves to another day', async () => {
    const before = await read('items', STOP)
    const [day] = await app.db.execute(
      'SELECT id FROM days WHERE trip_id = ? AND day_number = 2',
      [TRIP],
    )
    await editStop((form) => (form.dayId.value = String(day['id'])))

    const after = await read('items', STOP)
    expect(after).toEqual({
      ...before,
      day_id: day['id'],
      sort_order: after['sort_order'],
    })
  })

  it.each([
    ['duration', (form: Form) => (form.duration.value = '' as never)],
    ['cost_amount', (form: Form) => (form.costAmount.value = '' as never)],
    ['time_start', (form: Form) => (form.timeStart.value = '')],
  ])('empties the field that a person empties: %s', async (column, empty) => {
    const before = await read('items', STOP)
    await editStop(empty)

    expect(await read('items', STOP)).toEqual({
      ...before,
      [column]: null,
      ...(column === 'cost_amount' && { cost_currency: null }),
    })
  })

  describe('of the place of a stop', () => {
    const NOWHERE = {
      location_address: null,
      location_lat: null,
      location_lng: null,
      location_place_id: null,
    }

    it('keeps the address and the coordinates of the same place', async () => {
      const before = await read('items', STOP)
      await editStop((form) => (form.locationName.value = ' time out  market '))

      expect(await read('items', STOP)).toEqual({
        ...before,
        location_name: 'time out  market',
      })
    })

    it.each([
      ['Museum of the Sample', 'Museum of the Sample'],
      ['  ', null],
    ])('removes them for another place: "%s"', async (typed, saved) => {
      const before = await read('items', STOP)
      await editStop((form) => (form.locationName.value = typed))

      expect(await read('items', STOP)).toEqual({
        ...before,
        ...NOWHERE,
        location_name: saved,
      })
    })
  })

  it('of a booking keeps the rest of it', async () => {
    await app.db.execute(
      `UPDATE bookings SET extra_fields = json_set(extra_fields, '$.unknown', 'stays', '$.details.floor', 3) WHERE id = ?`,
      [BOOKING],
    )
    const before = await read('bookings', BOOKING)
    const service = new BookingService(app.db)
    const booking = await service.findById(BOOKING)
    await service.updateBooking({ ...booking!, name: 'Another name' })

    const after = await read('bookings', BOOKING)
    expect(after).toEqual({
      ...before,
      name: 'Another name',
      updated_at: after['updated_at'],
    })
  })

  it('of a trip keeps the rest of it', async () => {
    await app.db.execute('UPDATE trips SET extra_fields = ? WHERE id = ?', [
      EXTRA,
      TRIP,
    ])
    const before = await read('trips', TRIP)
    const trips = new TripRepository(app.db)
    const context = useTripContextStore()
    await context.loadTrip(TRIP, (slug) => trips.findWithEverything(slug))
    const readFrom = context.trip!
    await context.patchTrip(
      {
        name: 'Another name',
        start_date: readFrom.start_date,
        end_date: readFrom.end_date,
      },
      async (trip) => (await changeTrip(app.db, trip, readFrom, 0)).trip,
    )

    const after = await read('trips', TRIP)
    expect(after).toEqual({
      ...before,
      name: 'Another name',
      updated_at: after['updated_at'],
    })
  })
})
