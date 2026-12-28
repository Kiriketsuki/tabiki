// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { changeBackup, device, sampleDevice } from '@test/helpers/backup-device'
import {
  BackupError,
  unpackBackup,
} from '@/domains/trip-data/adapters/backup-archive'
import type { TripBackup } from '@/domains/trip-data/repositories/BackupRepository'

const sample = 'portugal-sample.trkip/records.json'
const dateMessage = 'Check the trip dates in this backup and try again.'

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

  it('keeps a number for a time and the data of an older trip file', async () => {
    const source = await sampleDevice()
    source.sql.exec(`
      UPDATE bookings SET extra_fields=json_set(extra_fields,
        '$.details.departure_time',2350,'$.details.future','keep','$.future',42)
        WHERE id='sample-flight-out';
    `)
    const target = await device()
    const archive = await source.backup.create()
    expect(await target.backup.restore(archive, () => true)).toBe(2)
    const row = target
      .records()
      .bookings.find((b) => b.id === 'sample-flight-out')
    expect(JSON.parse(String(row?.extra_fields))).toMatchObject({
      future: 42,
      details: { departure_time: 2350, future: 'keep' },
    })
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
    ['time', (data) => Object.assign(data.items[0], { time_start: '25:00' })],
    ['city', (data) => Object.assign(data.days[0], { cities: [1] })],
    ['place', (data) => Object.assign(data.destinations[0], { lat: 'north' })],
    ['pin', (data) => Object.assign(data.pins[0].location, { lng: 181 })],
    ['price', (d) => Object.assign(d.items[0], { cost: { amount: '2' } })],
    ['booking', (data) => Object.assign(data.bookings[0], { notes: [] })],
    ['budget', (d) => Object.assign(d.budget_plan!, { total_amount: '5' })],
    ['route', (data) => Object.assign(data.routes[0], { duration_s: [] })],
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
