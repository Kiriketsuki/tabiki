// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { readSampleFiles } from '@test/helpers/app-database'
import { changeBackup, device, sampleDevice } from '@test/helpers/backup-device'
import { importService } from '@test/helpers/full-sample-trip'
import {
  BackupError,
  unpackBackup,
} from '@/domains/trip-data/adapters/backup-archive'
import type { TripBackup } from '@/domains/trip-data/repositories/BackupRepository'

const sample = 'portugal-sample.trkip/records.json'
const dateMessage =
  'A trip in this backup has a wrong date. Nothing changed on this device.'
type Rows = Record<string, Record<string, unknown>[]>

describe('The records of a backup', () => {
  it('takes only known fields from each record', async () => {
    const source = await sampleDevice()
    const archive = await changeBackup<TripBackup>(
      await source.backup.create(),
      sample,
      (data) => {
        for (const group of Object.values(data)) {
          for (const row of Array.isArray(group) ? group : [group]) {
            if (row && typeof row === 'object')
              Object.assign(row, { new_field: true })
          }
        }
        Object.assign(data.bookings[0].details, { new_field: true })
        Object.assign(data.pins[0].location, { new_field: true })
        Object.assign(data, { new_group: [] })
      },
    )
    const { trips } = await unpackBackup(archive)
    for (const data of trips) {
      expect(data).not.toHaveProperty('new_group')
      for (const booking of data.bookings)
        expect(booking.details).not.toHaveProperty('new_field')
      for (const pin of data.pins)
        expect(pin.location).not.toHaveProperty('new_field')
      for (const group of Object.values(data)) {
        for (const row of Array.isArray(group) ? group : [group]) {
          if (row && typeof row === 'object')
            expect(row).not.toHaveProperty('new_field')
        }
      }
    }
  })

  it('brings back every row of a trip that the import accepts with warnings', async () => {
    const files = readSampleFiles()
    const first = files.get('day-1.trkip')!
    const trip = files.get('trip.trkip')!
    files.set(
      'day-1.trkip',
      first
        .replace(/cities:\s+- Lisbon/, 'cities: [7]')
        .replace("'09:10'", "'9:00'")
        .replace("'10:00'", "'24:00'")
        .replace("'10:20'", "'morning'")
        .replace('duration: 50', 'duration: 2h')
        .replace(
          'booked: true',
          'booked: yes\n    skipped: later\n    notes: 45',
        ),
    )
    files.set(
      'day-2.trkip',
      files
        .get('day-2.trkip')!
        .replace(/cities:\s+- Lisbon/, 'cities: Lisbon\nnotes: [By the river]')
        .replace(
          'booked: true',
          'booked: true\n    notes: [East door, Upstairs]\n    time_zone: [Lisbon]\n    fixed: [Ticket]\n    skipped: {when: Later}',
        ),
    )
    files.set(
      'day-3.trkip',
      files.get('day-3.trkip')!.replace(/cities:\s+- Sintra/, 'cities: 7'),
    )
    files.set(
      'day-4.trkip',
      files
        .get('day-4.trkip')!
        .replace(
          /cities:\s+- Lisbon/,
          'cities: [Lisbon, {name: Porto}]\ntime_zone: [Lisbon]',
        ),
    )
    files.set(
      'day-6.trkip',
      files.get('day-6.trkip')!.replace(/cities:\s+- Porto/, 'cities: 0'),
    )
    const flight = `638
      seat: 12
      custom_fields: [Gate 4]
      future: keep`
    const hotel = `'from 3 pm'
      phone: 12345
      room_type: { beds: 2 }
      custom_fields: Reception`
    const table = `bookings:
  - id: sample-table
    type: restaurant
    name: Lunch
    status: confirmed
    details:
      restaurant_name: Table
      reservation_time: '13:00'
      party_size: '4 people'
      dietary_notes: [No nuts]
      custom_fields: { table: { by: Window } }`
    files.set(
      'trip.trkip',
      trip
        .replace(
          'status: planning',
          'status: planning\nnotes: [Travel light]\ntime_zone: [Lisbon]',
        )
        .replace('name: Lisbon', 'name: Lisbon\n    time_zone: [Lisbon]')
        .replace('EXAMPLE1', '123456')
        .replace("'EX101'", flight)
        .replace("'2027-05-09T23:50'", '2350')
        .replace("'15:00'", hotel)
        .replace('bookings:', table),
    )
    const source = await device()
    const result = await importService(source.db).importTrip(files)
    expect(result.status).toBe('success')
    // Older imports kept this text. New ones name the line and skip it.
    expect(result.warnings).toContainEqual(
      expect.objectContaining({
        file: 'day-1.trkip',
        line: 15,
        code: 'UNREADABLE_FIELD',
      }),
    )
    source.sql.exec(
      "UPDATE items SET duration = '2h' WHERE id = 'arrive-lisbon'",
    )
    const before = await source.snapshot()
    const { bookings, days, destinations, items, trips }: Rows = before.records
    const extra = (row: Record<string, unknown>) =>
      JSON.parse(String(row.extra_fields))
    expect(extra(trips[0])).toMatchObject({
      notes: ['Travel light'],
      time_zone: ['Lisbon'],
    })
    expect(
      extra(destinations.find((row) => row.name === 'Lisbon')!).time_zone,
    ).toEqual(['Lisbon'])
    const day = (n: number) => days.find((row) => row.day_number === n)!
    expect(extra(day(4)).time_zone).toEqual(['Lisbon'])
    expect(extra(day(2)).notes).toEqual(['By the river'])
    expect(extra(items.find((row) => row.id === 'monastery')!)).toMatchObject({
      notes: ['East door', 'Upstairs'],
      time_zone: ['Lisbon'],
      fixed: ['Ticket'],
      skipped: { when: 'Later' },
    })
    expect(days.map((day) => day.cities)).toEqual(
      expect.arrayContaining([
        '[7]',
        '"Lisbon"',
        '7',
        '0',
        '["Lisbon",{"name":"Porto"}]',
      ]),
    )
    const stop = items.find((row) => row.id === 'arrive-lisbon')
    expect(stop).toMatchObject({
      time_start: '9:00',
      time_end: '24:00',
      duration: '2h',
    })
    const booking = (id: string) => bookings.find((row) => row.id === id)!
    const details = (id: string) => extra(booking(id)).details
    const code = booking('sample-flight-out').confirmation_code
    expect(Number(code)).toBe(123456)
    expect(details('sample-flight-out')).toMatchObject({
      flight_number: 638,
      seat: 12,
      departure_time: 2350,
      custom_fields: ['Gate 4'],
      future: 'keep',
    })
    expect(details('sample-hotel-lisbon')).toMatchObject({
      check_in_time: 'from 3 pm',
      room_type: { beds: 2 },
      custom_fields: 'Reception',
    })
    expect(details('sample-table')).toMatchObject({
      party_size: '4 people',
      dietary_notes: ['No nuts'],
      custom_fields: { table: { by: 'Window' } },
    })
    const target = await device()
    const archive = await source.backup.create()
    expect(await target.backup.restore(archive, () => true)).toBe(1)
    expect(await target.snapshot()).toEqual(before)
    expect(await target.backup.restore(archive, () => false)).toBe('identical')
  })

  it('keeps the map and place details of an older trip', async () => {
    const source = await sampleDevice()
    const cafe = {
      fsq_id: 'cafe',
      name: 'Cafe',
      categories: ['cafe'],
      hours: '9 to 5',
      tips: ['go early'],
      fetched_at: '2027-05-05',
    }
    const oldPin = {
      id: 'old',
      source: 'user',
      location: { lat: 38.7, lng: -9.1 },
    }
    const map = {
      pins: [oldPin],
      tile_regions: [],
      poi_cache: { cafe },
    }
    source.sql
      .prepare('UPDATE trips SET extra_fields=? WHERE id=?')
      .run(JSON.stringify({ sample: true, map }), 'portugal-sample')
    source.sql
      .prepare('UPDATE pins SET poi_data=?, sort_order=1.5')
      .run(JSON.stringify(cafe))
    const archive = await source.backup.create()
    const target = await device()
    expect(await target.backup.restore(archive, () => true)).toBe(2)
    expect(await target.snapshot()).toEqual(await source.snapshot())
    expect(await target.backup.restore(archive, () => false)).toBe('identical')
  })

  it('adds one trip and leaves the other trip and its files alone', async () => {
    const source = await sampleDevice()
    const archive = await changeBackup<TripBackup>(
      await source.backup.createForTrip('second'),
      'second.trkip/records.json',
      (data) => {
        Object.assign(data, {
          booking_budget_overrides: [
            {
              booking_id: 'sample-hotel-porto',
              excluded: 0,
              override_category: null,
              updated_at: '',
            },
          ],
        })
      },
    )
    const before = await source.snapshot()
    source.sql.exec("DELETE FROM trips WHERE id='second'")
    expect(await source.backup.restore(archive, () => false)).toBe(1)
    expect(await source.snapshot()).toEqual(before)
  })

  it.each<[string, (data: TripBackup) => void]>([
    ['start', (data) => Object.assign(data.trip, { start_date: 'soon' })],
    ['end', (data) => Object.assign(data.trip, { end_date: '2027-02-29' })],
    ['day', (data) => Object.assign(data.days[0], { date: '2027-04-31' })],
    ['list', (data) => Object.assign(data, { days: {} })],
    ['record', (data) => Object.assign(data, { routes: [null] })],
    ['id', (data) => Object.assign(data.days[0], { id: '' })],
    ['trip', (data) => Object.assign(data.pins[0], { trip_id: 'second' })],
    ['booking', (d) => Object.assign(d.overrides[0], { booking_id: 'gone' })],
  ])('rejects a wrong %s before it asks or saves', async (field, change) => {
    const target = await sampleDevice()
    const original = await target.backup.create()
    const archive = await changeBackup(original, sample, change)
    target.sql.exec("UPDATE trips SET name='Keep' WHERE id='second'")
    const before = await target.snapshot()
    const ask = vi.fn(() => true)
    const restore = target.backup.restore(archive, ask)
    await expect(restore).rejects.toBeInstanceOf(BackupError)
    if (['start', 'end', 'day'].includes(field))
      await expect(restore).rejects.toThrow(dateMessage)
    expect(ask).not.toHaveBeenCalled()
    expect(await target.snapshot()).toEqual(before)
  })

  it('leaves out a bad field and keeps the rest, also on a second restore', async () => {
    const source = await sampleDevice()
    const archive = await changeBackup<TripBackup>(
      await source.backup.create(),
      sample,
      (data) => {
        const stop = data.items.find((item) => item.id === 'arrive-lisbon')!
        Object.assign(stop, { notes: ['a list'] })
        Object.assign(stop.location!, { lat: 999 })
        const booking = data.bookings.find(
          (row) => row.id === 'sample-flight-out',
        )!
        Object.assign(booking, { notes: { name: 'a record' } })
        Object.assign(data.destinations[0], { lng: -181 })
        Object.assign(data.pins[0].location, { lat: -91 })
      },
    )
    const target = await device()
    expect(await target.backup.restore(archive, () => true)).toBe(2)
    const rows: Rows = target.records()
    const stop = rows.items.find((row) => row.id === 'arrive-lisbon')
    expect(stop).toMatchObject({
      location_name: 'Lisbon Airport',
      location_lat: null,
    })
    expect(JSON.parse(String(stop?.extra_fields))).toEqual({
      sample: true,
      notes: ['a list'],
    })
    const flight = rows.bookings.find((row) => row.id === 'sample-flight-out')
    expect(flight?.notes).toBeNull()
    expect(rows.destinations.some((row) => row.lng === 0)).toBe(true)
    expect(rows.pins[0]).toMatchObject({ name: 'Airport', lat: 0, lng: 0 })
    const ask = vi.fn(() => false)
    expect(await target.backup.restore(archive, ask)).toBe('identical')
    expect(ask).not.toHaveBeenCalled()
  })

  it('restores a day without a date and empty optional fields', async () => {
    const source = await sampleDevice()
    source.sql.exec(`
      UPDATE trips SET body='', home_currency='';
      UPDATE days SET date='', title=NULL, cities=NULL, body='' WHERE day_number=7;
      UPDATE destinations SET lat=0, lng=0, country=NULL;
      UPDATE items SET time_start='', time_end='', category='', duration=NULL,
        location_lat=NULL, location_lng=NULL, cost_amount=NULL, cost_currency=NULL;
      UPDATE bookings SET date_start='', date_end='', notes='', provider=NULL,
        cost_amount=NULL, cost_currency=NULL, confirmation_code=NULL;
    `)
    const target = await device()
    const archive = await source.backup.create()
    expect(await target.backup.restore(archive, () => true)).toBe(2)
    expect(await target.snapshot()).toEqual(await source.snapshot())
  })
})
