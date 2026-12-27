// @vitest-environment node
import { expect, it } from 'vitest'
import { sampleDevice } from '@test/helpers/backup-device'
import { BookingService } from '@/domains/booking/services/BookingService'
import { BudgetService } from '@/domains/budget/services/BudgetService'
import { PinRepository } from '@/domains/map/repositories/PinRepository'
import { createPinStore } from '@/domains/map/stores/use-pin-store'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { RouteRepository } from '@/domains/route/repositories/RouteRepository'
import { ItemRepository } from '@/domains/itinerary/repositories/ItemRepository'

const id = 'portugal-sample'
type Phone = Awaited<ReturnType<typeof sampleDevice>>

// Abort each row in turn, including the last one. Compare all tables and
// attachment bytes before trying the same operation again on the same phone.
async function failEachWrite<T>(
  phone: Phone,
  steps: string[],
  save: () => Promise<T>,
) {
  const before = await phone.snapshot()
  let count = 0
  let fail = 0
  phone.sql.function('fail_write', () => Number(++count === fail))
  for (const [index, step] of [...new Set(steps)].entries()) {
    phone.sql.exec(`CREATE TEMP TRIGGER refuse_${index} BEFORE ${step}
      WHEN fail_write() BEGIN SELECT RAISE(ABORT, 'refused'); END`)
  }
  for (fail = 1; fail <= steps.length; fail++) {
    count = 0
    await expect(save(), steps[fail - 1]).rejects.toThrow('refused')
    expect(await phone.snapshot(), steps[fail - 1]).toEqual(before)
  }
  count = 0
  fail = 0
  const result = await save()
  expect(count).toBe(steps.length)
  expect(phone.sql.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  return result
}

it('keeps budget setup available if any category fails', async () => {
  const phone = await sampleDevice()
  const service = BudgetService.fromDb(phone.db)
  const plan = await failEachWrite(
    phone,
    [
      'INSERT ON budget_plans',
      ...Array<string>(5).fill('INSERT ON budget_categories'),
    ],
    () =>
      service.createPlan({
        tripId: 'second',
        homeCurrency: 'EUR',
        totalAmount: 500,
        allocations: { food: 200 },
      }),
  )
  const categories = await service.getCategoriesForPlan(plan.id)
  expect(categories).toHaveLength(5)
  expect(categories.find((c) => c.category === 'food')?.allocated_amount).toBe(
    200,
  )
})

for (const edit of [false, true]) {
  it(`saves a ${edit ? 'changed' : 'new'} booking and its stop links together`, async () => {
    const phone = await sampleDevice()
    const service = new BookingService(phone.db)
    const original = (await service.findById('sample-flight-out'))!
    const booking = {
      ...original,
      id: edit ? original.id : 'new-flight',
      name: 'Changed flight',
    }
    const stops = ['arrive-lisbon', 'metro-to-hotel']
    const saved = await failEachWrite(
      phone,
      [
        edit ? 'UPDATE ON bookings' : 'INSERT ON bookings',
        ...(edit ? ['DELETE ON booking_item_links'] : []),
        'INSERT ON booking_item_links',
        'INSERT ON booking_item_links',
      ],
      () =>
        edit
          ? service.updateBooking(booking, stops)
          : service.createBooking(booking, stops),
    )
    expect(await service.findById(saved.id)).toMatchObject({
      name: booking.name,
    })
    expect(
      (await service.findLinksByBookingId(saved.id)).map((l) => l.item_id),
    ).toEqual(stops)
  })
}

for (const existing of [true, false]) {
  it(`adds a ${existing ? 'saved' : 'search'} pin and its stop to a day together`, async () => {
    const phone = await sampleDevice()
    const repo = new PinRepository(phone.db)
    const original = (await repo.findById('pin'))!
    const pin = {
      ...original,
      id: existing ? 'pin' : 'search',
      day_id: null,
      sort_order: null,
    }
    if (existing) await repo.update(pin)
    const store = createPinStore({ db: phone.db })
    const before = phone.records().items.length
    const saved = await failEachWrite(
      phone,
      ['INSERT ON items', existing ? 'UPDATE ON pins' : 'INSERT ON pins'],
      () => store.promotePoiToItinerary({ pin, dayId: original.day_id! }),
    )
    expect(phone.records().items).toHaveLength(before + 1)
    expect(await repo.findById(pin.id)).toMatchObject({
      source: 'itinerary',
      day_id: saved.item.day_id,
    })
  })
}

it('keeps a trip and all three of its days together', async () => {
  const phone = await sampleDevice()
  const repo = new TripRepository(phone.db)
  const trip = {
    ...(await repo.findById(id))!,
    id: 'new',
    slug: 'new',
    end_date: '2027-05-12',
  }
  const result = await failEachWrite(
    phone,
    ['INSERT ON trips', 'INSERT ON days', 'INSERT ON days', 'INSERT ON days'],
    () => repo.createWithDays(trip),
  )
  expect(result.createdDayNumbers).toEqual([1, 2, 3])
  expect(
    (await repo.findWithEverything('new'))?.days.map((d) => d.date),
  ).toEqual(['2027-05-10', '2027-05-11', '2027-05-12'])
})

it('drops the first pin with one destination and keeps that destination on the next drop', async () => {
  const phone = await sampleDevice()
  const repo = new PinRepository(phone.db)
  const pin = {
    ...(await repo.findById('pin'))!,
    id: 'first',
    trip_id: 'second',
    source: 'user' as const,
    day_id: null,
    sort_order: null,
  }
  await failEachWrite(phone, ['INSERT ON pins', 'INSERT ON destinations'], () =>
    repo.drop(pin, true),
  )
  await repo.drop({ ...pin, id: 'next' }, false)
  const trip = await new TripRepository(phone.db).findWithEverything('second')
  expect(trip?.pins).toHaveLength(2)
  expect(trip?.destinations).toHaveLength(1)
})

for (const action of ['INSERT', 'UPDATE', 'DELETE']) {
  it(`saves the stop locations with the route ${action}`, async () => {
    const gap = action === 'DELETE'
    const phone = await sampleDevice()
    const repo = new RouteRepository(phone.db)
    const route = (await repo.findById('route'))!
    if (action === 'INSERT') await repo.delete(route.id)
    const items = new ItemRepository(phone.db)
    const from = (await items.findById(route.from_item_id))!
    const to = (await items.findById(route.to_item_id))!
    const updated = (gap ? [from] : [from, to]).map((item, index) => ({
      ...item,
      location: { name: item.name, lat: 38 + index, lng: -9 },
    }))
    await failEachWrite(
      phone,
      [...updated.map(() => 'UPDATE ON items'), action + ' ON routes'],
      () =>
        repo.saveComputed(
          route.id,
          gap ? null : { ...route, distance_m: 500 },
          [from, to],
          updated,
        ),
    )
    expect((await repo.findById(route.id))?.distance_m).toBe(
      gap ? undefined : 500,
    )
    for (const item of updated)
      expect((await items.findById(item.id))?.location).toMatchObject(
        item.location,
      )
  })
}

it('refuses to create a second stop from a pin that another window added', async () => {
  const phone = await sampleDevice()
  const repo = new PinRepository(phone.db)
  const pin = (await repo.findById('pin'))!
  const store = createPinStore({ db: phone.db })
  const add = () => store.promotePoiToItinerary({ pin, dayId: pin.day_id! })
  await add()
  const saved = await phone.snapshot()
  await expect(add()).rejects.toThrow('place or day changed')
  expect(await phone.snapshot()).toEqual(saved)
})

it('keeps the booking and old links if a stop went away', async () => {
  const phone = await sampleDevice()
  const service = new BookingService(phone.db)
  const booking = (await service.findById('sample-flight-out'))!
  const saved = await phone.snapshot()
  await expect(
    service.updateBooking({ ...booking, name: 'New name' }, ['gone']),
  ).rejects.toThrow('stops changed')
  expect(await phone.snapshot()).toEqual(saved)
})

it('keeps a location that changed while the route service was working', async () => {
  const phone = await sampleDevice()
  const repo = new RouteRepository(phone.db)
  const route = (await repo.findById('route'))!
  const items = new ItemRepository(phone.db)
  const from = (await items.findById(route.from_item_id))!
  const to = (await items.findById(route.to_item_id))!
  await items.updateLocation(from.id, { name: 'New address' })
  const saved = await phone.snapshot()
  await expect(
    repo.saveComputed(
      route.id,
      null,
      [from, to],
      [{ ...from, location: { name: 'Earlier address', lat: 38, lng: -9 } }],
    ),
  ).rejects.toThrow('stop changed')
  expect(await phone.snapshot()).toEqual(saved)
})
