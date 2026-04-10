import { describe, it, expect } from 'vitest'
import {
  parseTrip,
  serializeTrip,
  parseDay,
  serializeDay,
  parseFolder,
  serializeFolder,
} from '@/lib/trkip-format'

const TRIP_RAW = `---
type: trip
format_version: "1.0"
name: Roundtrip Test
slug: roundtrip-test
start_date: 2026-04-10
end_date: 2026-04-11
home_currency: SGD
destinations:
  - name: Tokyo
    lat: 35.67
    lng: 139.65
map:
  pins:
    - id: pin-1
      trip_id: roundtrip-test
      source: poi
      day_id: null
      sort_order: null
      location:
        lat: 35.67
        lng: 139.65
        name: Tokyo Pin
      poi_data: null
      created_at: "2026-04-10T00:00:00.000Z"
      updated_at: "2026-04-10T00:00:00.000Z"
  tile_regions: []
  poi_cache: {}
---

Some trip notes.`

const TRIP_WITH_BOOKINGS_RAW = `---
type: trip
format_version: "1.0"
name: Roundtrip Test
slug: roundtrip-test
start_date: 2026-04-10
end_date: 2026-04-11
home_currency: SGD
destinations:
  - name: Tokyo
    lat: 35.67
    lng: 139.65
bookings:
  - id: ana-nh203
    type: flight
    status: confirmed
    name: ANA NH203
    confirmation_code: ABC123
    provider: ANA
    date_start: 2026-04-10
    date_end: 2026-04-10
    details:
      airline: ANA
      flight_number: NH203
      departure_time: "10:30"
      arrival_time: "14:00"
      cabin_class: economy
    item_ids:
      - test-a1b2
    attachments:
      - id: ana-confirmation
        kind: document
        filename: ana-confirmation.pdf
        mime_type: application/pdf
        file_path: bookings/roundtrip-test/ana-nh203/ana-confirmation.pdf
        size_bytes: 1024
        created_at: "2026-04-10T00:00:00.000Z"
---

Some trip notes.`

const DAY_RAW = `---
type: day
format_version: "1.0"
trip: roundtrip-test
date: 2026-04-10
day_number: 1
items:
  - id: test-a1b2
    type: activity
    name: Test Activity
    time_start: "09:00"
    cost:
      amount: 500
      currency: USD
---

Day notes.`

describe('roundtrip', () => {
  it('trip: parse → serialize → parse yields same data', () => {
    const first = parseTrip(TRIP_RAW)
    expect(first.data).not.toBeNull()

    const serialized = serializeTrip(first.data!)
    const second = parseTrip(serialized)

    expect(second.data!.name).toBe(first.data!.name)
    expect(second.data!.slug).toBe(first.data!.slug)
    expect(second.data!.destinations).toEqual(first.data!.destinations)
    expect(second.data!.body).toBe(first.data!.body)
  })

  it('day: parse → serialize → parse yields same data', () => {
    const first = parseDay(DAY_RAW)
    expect(first.data).not.toBeNull()

    const serialized = serializeDay(first.data!)
    const second = parseDay(serialized)

    expect(second.data!.items).toEqual(first.data!.items)
    expect(second.data!.body).toBe(first.data!.body)
  })

  it('folder: parse → serialize → parse yields same data', () => {
    const files = new Map([
      ['trip.trkip', TRIP_RAW],
      ['day-1.trkip', DAY_RAW],
    ])

    const first = parseFolder(files)
    expect(first.data).not.toBeNull()

    const serialized = serializeFolder(first.data!)
    const second = parseFolder(serialized)

    expect(second.data!.trip.name).toBe(first.data!.trip.name)
    expect(second.data!.days).toHaveLength(first.data!.days.length)
    expect(second.data!.days[0].items).toEqual(first.data!.days[0].items)
  })

  it('unknown fields survive roundtrip', () => {
    const withExtra = TRIP_RAW.replace(
      'home_currency: SGD',
      'home_currency: SGD\ncustom_field: preserved',
    )
    const first = parseTrip(withExtra)
    const serialized = serializeTrip(first.data!)
    const second = parseTrip(serialized)

    expect(second.data!.custom_field).toBe('preserved')
  })

  it('map block survives trip roundtrip', () => {
    const first = parseTrip(TRIP_RAW)
    expect(first.data?.map).toBeDefined()

    const serialized = serializeTrip(first.data!)
    const second = parseTrip(serialized)

    expect(second.data!.map?.pins).toHaveLength(1)
    expect(second.data!.map?.pins[0].location.name).toBe('Tokyo Pin')
  })

  it('bookings survive trip roundtrip', () => {
    const first = parseTrip(TRIP_WITH_BOOKINGS_RAW)
    expect(first.data).not.toBeNull()

    const serialized = serializeTrip(first.data!)
    const second = parseTrip(serialized)

    expect(second.data!.bookings).toEqual(first.data!.bookings)
  })
})
