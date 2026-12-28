// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import type { FullTrip } from '@/domains/trip/models/persisted'
import type { BookingType } from '@/domains/booking/models/booking-types'
import {
  buildSharedCopy,
  type ShareSwitches,
} from '@/domains/sharing/services/shared-copy'
import { validateForImport } from '@/domains/trip-data/validators/import-validator'
import { parseFolder, serializeFolder } from '@/lib/trkip-format'
import { sampleDevice } from '@test/helpers/backup-device'
import { markedTrip } from '@test/helpers/marked-trip'

const NOTHING: ShareSwitches = {
  bookingCodes: false,
  costs: false,
  notes: false,
}
const CODES: ShareSwitches = { ...NOTHING, bookingCodes: true }
const COSTS: ShareSwitches = { ...NOTHING, costs: true }
const NOTES: ShareSwitches = { ...NOTHING, notes: true }
const ALL: ShareSwitches = { bookingCodes: true, costs: true, notes: true }

const OFF_OR_ON = [false, true]
const EACH_MIX: ShareSwitches[] = OFF_OR_ON.flatMap((bookingCodes) =>
  OFF_OR_ON.flatMap((costs) =>
    OFF_OR_ON.map((notes) => ({ bookingCodes, costs, notes })),
  ),
)

const textOf = (trip: FullTrip, switches: ShareSwitches): string =>
  [...serializeFolder(buildSharedCopy(trip, switches)).values()].join('\n')

// These lists repeat the table in section 5 of the design. A field that is new in
// the app stays out of the shared copy until a person adds it here and in the code.
const ALWAYS = [
  'trips.id',
  'trips.name',
  'trips.start_date',
  'trips.end_date',
  'destinations.name',
  'destinations.lat',
  'destinations.lng',
  'destinations.country',
  'destinations.time_zone',
  'days.date',
  'days.day_number',
  'days.title',
  'days.cities',
  'items.id',
  'items.type',
  'items.name',
  'items.time_start',
  'items.time_end',
  'items.duration',
  'items.category',
  'items.location_name',
  'items.location_address',
  'items.location_lat',
  'items.location_lng',
  'pins.id',
  'pins.sort_order',
  'pins.lat',
  'pins.lng',
  'pins.name',
  'pins.address',
  'bookings.id',
  'bookings.name',
  'bookings.provider',
  'bookings.date_start',
  'bookings.date_end',
]

const WITH_CODES = ['bookings.confirmation_code', 'bookings.notes']

const WITH_NOTES = ['trips.body', 'days.body', 'items.extra_notes']

const WITH_COSTS = [
  'trips.home_currency',
  'items.cost_amount',
  'items.cost_currency',
  'bookings.cost_amount',
  'bookings.cost_currency',
  'budget_plans.home_currency',
  'budget_plans.total_amount',
  'budget_categories.allocated_amount',
]

const details = (...names: string[]) =>
  names.map((name) => `bookings.details.${name}`)

const DETAILS: Record<BookingType, { always: string[]; withCodes: string[] }> =
  {
    flight: {
      always: details(
        'airline',
        'flight_number',
        'departure_terminal',
        'arrival_terminal',
        'departure_time',
        'arrival_time',
      ),
      withCodes: details('seat'),
    },
    hotel: {
      always: details(
        'property_name',
        'check_in_time',
        'check_out_time',
        'address',
      ),
      withCodes: [],
    },
    activity: {
      always: details('venue', 'time_slot'),
      withCodes: details('special_instructions'),
    },
    restaurant: {
      always: details('restaurant_name', 'reservation_time'),
      withCodes: [],
    },
    generic: {
      always: [],
      withCodes: ['bookings.custom_key', 'bookings.custom_value'],
    },
  }

const BOOKING_TYPES = Object.keys(DETAILS) as BookingType[]

/** All paths to a value, such as `trip.bookings[].status`. */
function pathsOf(value: unknown, path: string): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((entry) => pathsOf(entry, `${path}[]`))
  }
  if (value === null || typeof value !== 'object') {
    return value === undefined ? [] : [path]
  }
  return Object.entries(value).flatMap(([key, entry]) =>
    pathsOf(entry, `${path}.${key}`),
  )
}

/** Adds an unknown field to each object, at each depth. */
function withUnknownFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withUnknownFields)
  if (value === null || typeof value !== 'object') return value
  return {
    ...Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [
        key,
        withUnknownFields(entry),
      ]),
    ),
    added_next_year: 'SECRET',
  }
}

describe('shared copy of a trip with a marker in each column', () => {
  describe.each(BOOKING_TYPES)('with a booking of the type %s', (type) => {
    let marked: Awaited<ReturnType<typeof markedTrip>>
    beforeAll(async () => {
      marked = await markedTrip(type)
    })

    it.each(EACH_MIX)('holds only the listed fields with %o', (switches) => {
      const allowed = [
        ...ALWAYS,
        ...DETAILS[type].always,
        ...(switches.bookingCodes
          ? [...WITH_CODES, ...DETAILS[type].withCodes]
          : []),
        ...(switches.costs ? WITH_COSTS : []),
        ...(switches.notes ? WITH_NOTES : []),
      ]
      expect(marked.markersIn(textOf(marked.trip, switches))).toEqual(
        [...allowed].sort(),
      )
    })
  })

  // Some values cannot be a marker, such as `true` or a booking status.
  it('has only the listed keys with all switches', async () => {
    const { trip } = await markedTrip('flight')
    const copy = buildSharedCopy(trip, { ...ALL, plannerName: 'Ana' })
    expect([...new Set(pathsOf(copy, 'copy'))].sort()).toMatchInlineSnapshot(`
      [
        "copy.days[].body",
        "copy.days[].cities[]",
        "copy.days[].date",
        "copy.days[].day_number",
        "copy.days[].format_version",
        "copy.days[].items[].booked",
        "copy.days[].items[].category",
        "copy.days[].items[].cost.amount",
        "copy.days[].items[].cost.currency",
        "copy.days[].items[].duration",
        "copy.days[].items[].id",
        "copy.days[].items[].location.address",
        "copy.days[].items[].location.lat",
        "copy.days[].items[].location.lng",
        "copy.days[].items[].location.name",
        "copy.days[].items[].name",
        "copy.days[].items[].notes",
        "copy.days[].items[].skipped",
        "copy.days[].items[].time_end",
        "copy.days[].items[].time_start",
        "copy.days[].items[].type",
        "copy.days[].title",
        "copy.days[].trip",
        "copy.days[].type",
        "copy.trip.body",
        "copy.trip.bookings[].budget.category",
        "copy.trip.bookings[].budget.excluded",
        "copy.trip.bookings[].confirmation_code",
        "copy.trip.bookings[].cost_amount",
        "copy.trip.bookings[].cost_currency",
        "copy.trip.bookings[].date_end",
        "copy.trip.bookings[].date_start",
        "copy.trip.bookings[].details.airline",
        "copy.trip.bookings[].details.arrival_terminal",
        "copy.trip.bookings[].details.arrival_time",
        "copy.trip.bookings[].details.departure_terminal",
        "copy.trip.bookings[].details.departure_time",
        "copy.trip.bookings[].details.flight_number",
        "copy.trip.bookings[].details.seat",
        "copy.trip.bookings[].has_ticket",
        "copy.trip.bookings[].id",
        "copy.trip.bookings[].item_ids[]",
        "copy.trip.bookings[].name",
        "copy.trip.bookings[].notes",
        "copy.trip.bookings[].provider",
        "copy.trip.bookings[].status",
        "copy.trip.bookings[].type",
        "copy.trip.budget.categories[].allocated_amount",
        "copy.trip.budget.categories[].category",
        "copy.trip.budget.home_currency",
        "copy.trip.budget.total_amount",
        "copy.trip.destinations[].country",
        "copy.trip.destinations[].lat",
        "copy.trip.destinations[].lng",
        "copy.trip.destinations[].name",
        "copy.trip.destinations[].time_zone",
        "copy.trip.end_date",
        "copy.trip.format_version",
        "copy.trip.home_currency",
        "copy.trip.map.pins[].created_at",
        "copy.trip.map.pins[].day_id",
        "copy.trip.map.pins[].id",
        "copy.trip.map.pins[].location.address",
        "copy.trip.map.pins[].location.lat",
        "copy.trip.map.pins[].location.lng",
        "copy.trip.map.pins[].location.name",
        "copy.trip.map.pins[].poi_data",
        "copy.trip.map.pins[].sort_order",
        "copy.trip.map.pins[].source",
        "copy.trip.map.pins[].trip_id",
        "copy.trip.map.pins[].updated_at",
        "copy.trip.name",
        "copy.trip.planner_name",
        "copy.trip.slug",
        "copy.trip.start_date",
        "copy.trip.type",
      ]
    `)
  })

  it('stays the same when each object gets an unknown field', async () => {
    const { trip } = await markedTrip('flight')
    const next = withUnknownFields(trip) as FullTrip
    expect(buildSharedCopy(next, ALL)).toEqual(buildSharedCopy(trip, ALL))
  })

  it('drops a listed field that holds something else than plain text', async () => {
    const { trip } = await markedTrip('flight')
    const odd = { note: 'SECRET' }
    const next: FullTrip = {
      ...trip,
      destinations: trip.destinations.map((d) => ({ ...d, time_zone: odd })),
      days: trip.days.map((day) => ({
        ...day,
        cities: [odd] as unknown as string[],
      })),
      items: trip.items.map((item) => ({ ...item, skipped: odd })),
    }
    expect(textOf(next, ALL)).not.toContain('SECRET')
  })
})

describe('shared copy of the Portugal sample trip', () => {
  let trip: FullTrip
  beforeAll(async () => {
    const { db, sql } = await sampleDevice()
    sql.exec(`
      UPDATE destinations SET extra_fields = '{"time_zone":"Europe/Lisbon"}';
      UPDATE items SET extra_fields = '{"skipped":true,"fixed":true,"notes":"Stop note"}'
        WHERE id = 'metro-to-hotel';
      UPDATE bookings SET confirmation_code = ' ' WHERE id = 'sample-hotel-porto';
      INSERT OR REPLACE INTO booking_budget_overrides
        SELECT id, 1, 'misc', '' FROM bookings;
    `)
    trip = (await new TripRepository(db).findWithEverything('portugal-sample'))!
  })

  const bookingsOf = (switches: ShareSwitches) =>
    buildSharedCopy(trip, switches).trip.bookings ?? []

  it('holds the plan, places and times with no switch', () => {
    const { trip: shared, days } = buildSharedCopy(trip, NOTHING)
    expect(shared).toMatchObject({
      name: 'Portugal Sample',
      slug: 'portugal-sample',
      start_date: '2027-05-10',
      end_date: '2027-05-16',
      body: '',
    })
    expect(shared.destinations.map((d) => [d.name, d['time_zone']])).toEqual([
      ['Lisbon', 'Europe/Lisbon'],
      ['Porto', 'Europe/Lisbon'],
    ])
    expect(days.map((day) => day.day_number)).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(days[0].items[0]).toEqual({
      id: 'arrive-lisbon',
      type: 'transport',
      name: 'Arrive in Lisbon on EX101',
      time_start: '09:10',
      time_end: '10:00',
      duration: 50,
      category: 'flight',
      booked: true,
      location: {
        name: 'Lisbon Airport',
        address: 'Lisbon',
        lat: 38.7742,
        lng: -9.1342,
      },
    })
  })

  it('keeps `skipped` and drops `fixed`', () => {
    const stop = buildSharedCopy(trip, ALL).days[0].items[1]
    expect(stop['skipped']).toBe(true)
    expect(stop).not.toHaveProperty('fixed')
  })

  it('marks each booking that has a code when the code stays out', () => {
    expect(
      bookingsOf(NOTHING).map(({ id, has_code }) => [id, has_code]),
    ).toEqual([
      ['sample-flight-out', true],
      ['sample-hotel-lisbon', true],
      ['sample-hotel-porto', undefined],
    ])
    expect(textOf(trip, NOTHING)).not.toContain('EXAMPLE')
  })

  it('holds the codes and no mark with the switch for booking codes', () => {
    const [flight] = bookingsOf(CODES)
    expect(flight.confirmation_code).toBe('EXAMPLE1')
    expect(flight.notes).toBe('Sample note')
    expect(flight).not.toHaveProperty('has_code')
  })

  it.each([
    ['no switch', NOTHING],
    ['each switch', ALL],
  ])('says only that a ticket exists, with %s', (_name, switches) => {
    const [flight, ...others] = bookingsOf(switches)
    expect(flight).toMatchObject({ id: 'sample-flight-out', has_ticket: true })
    for (const other of others) expect(other).not.toHaveProperty('has_ticket')

    const files = trip.booking_attachments ?? []
    expect(files.length).toBeGreaterThan(0)
    const text = textOf(trip, switches)
    for (const { id, filename, file_path: path, mime_type: type } of files) {
      for (const part of [id, filename, path, type]) {
        expect(text).not.toContain(part)
      }
    }
  })

  it('holds the name for the group on one short line', () => {
    const plannerName = `  Ana\n of ${'x'.repeat(60)}`
    const copy = buildSharedCopy(trip, { ...NOTHING, plannerName })
    const name = copy.trip['planner_name'] as string
    expect(name).toMatch(/^Ana of x+$/)
    expect(name).toHaveLength(40)
  })

  it.each([undefined, '', '  '])('has no name with %o', (plannerName) => {
    const copy = buildSharedCopy(trip, { ...ALL, plannerName })
    expect(copy.trip).not.toHaveProperty('planner_name')
  })

  it('hides a booking code that stands in the name', () => {
    const plannerName = 'Ana EXAMPLE1'
    expect(textOf(trip, { ...NOTHING, plannerName })).not.toContain('EXAMPLE1')
  })

  it('has no sign when the planner has no file', () => {
    const text = textOf({ ...trip, booking_attachments: [] }, ALL)
    expect(text).not.toContain('has_ticket')
  })

  it('shows no cost and no currency until the switch for costs is on', () => {
    const closed = textOf(trip, CODES)
    for (const word of ['cost', 'budget', 'EUR', 'SGD']) {
      expect(closed).not.toContain(word)
    }
    const { trip: shared, days } = buildSharedCopy(trip, COSTS)
    expect(shared.home_currency).toBe('SGD')
    expect(shared.budget?.total_amount).toBe(2500)
    expect(shared.bookings?.[0].cost_amount).toBe(240)
    expect(shared.bookings?.[0].budget).toEqual({
      excluded: true,
      category: 'misc',
    })
    expect(days[0].items[1].cost).toEqual({ amount: 200, currency: 'EUR' })
  })

  it.each([0, 1, 2, 3, 4, 5, 6, 7])(
    'says how a booking counts in the budget only with costs, set %i of 8',
    (set) => {
      const switches = {
        costs: (set & 1) > 0,
        bookingCodes: (set & 2) > 0,
        notes: (set & 4) > 0,
      }
      const bookings = bookingsOf(switches)
      expect(bookings.length).toBeGreaterThan(0)
      for (const booking of bookings) {
        expect('budget' in booking).toBe(switches.costs)
      }
      const text = textOf(trip, switches)
      expect(text.includes('excluded')).toBe(switches.costs)
    },
  )

  it('holds the notes of the trip, the days and the stops only with the switch', () => {
    const notesOf = (switches: ShareSwitches) => {
      const { trip: shared, days } = buildSharedCopy(trip, switches)
      return [shared.body, days[0].body, days[0].items[1]['notes']]
    }
    expect(notesOf(NOTHING)).toEqual(['', '', undefined])
    expect(notesOf(NOTES)).toEqual([trip.trip.body, 'Sample day', 'Stop note'])
  })

  it('keeps the link from a booking to its stop', () => {
    expect(bookingsOf(NOTHING)[0].item_ids).toEqual(['arrive-lisbon'])
  })

  it('names the day of a pin by its date, and never by its own id', () => {
    const [pin] = buildSharedCopy(trip, ALL).trip.map!.pins
    expect(pin.day_id).toBe('portugal-sample/2027-05-10')
    expect(pin.poi_data).toBeNull()
    expect(textOf(trip, ALL)).not.toContain(trip.days[0].id)
  })

  it.each(EACH_MIX)(
    'is a trip that Tabiki can read again with %o',
    (switches) => {
      const copy = buildSharedCopy(trip, switches)
      const { data, validation } = parseFolder(serializeFolder(copy))
      expect(validation.errors).toEqual([])
      expect(validateForImport(data!).errors).toEqual([])
      expect(data).toEqual(JSON.parse(JSON.stringify(copy)))
    },
  )

  it('does not change the trip of the planner', () => {
    const before = structuredClone(trip)
    buildSharedCopy(trip, NOTHING)
    expect(trip).toEqual(before)
  })
})

describe('a booking code outside its own field', () => {
  let trip: FullTrip
  beforeAll(async () => {
    const { db, sql } = await sampleDevice()
    // The stop gets its new ID before the rows that point to it, so the database
    // checks its rules at the end of the transaction.
    sql.exec(`
      BEGIN;
      PRAGMA defer_foreign_keys = ON;
      UPDATE trips SET body = 'Order number 99887766. Flight example-1';
      UPDATE days SET body = 'Call the hotel with EXAMPLE 2', title = 'EXAMPLE1 day';
      UPDATE items SET id = 'stop-example3', name = 'Check in, code EXAMPLE3',
        location_name = 'Hotel (example3)', extra_fields = '{"notes":"Ask for EXAMPLE1"}'
        WHERE id = 'arrive-lisbon';
      UPDATE booking_item_links SET item_id = 'stop-example3'
        WHERE item_id = 'arrive-lisbon';
      UPDATE routes SET from_item_id = 'stop-example3'
        WHERE from_item_id = 'arrive-lisbon';
      UPDATE bookings SET name = 'Flight EXAMPLE1' WHERE id = 'sample-flight-out';
      UPDATE pins SET name = 'EXAMPLE2';
      COMMIT;
    `)
    trip = (await new TripRepository(db).findWithEverything('portugal-sample'))!
  })

  it.each([NOTHING, COSTS, NOTES, { ...ALL, bookingCodes: false }])(
    'stays out of each text with %o',
    (switches) => {
      expect(textOf(trip, switches)).not.toMatch(/example[ -]?[123]/i)
    },
  )

  it('leaves the rest of the text', () => {
    const { trip: shared, days } = buildSharedCopy(trip, NOTES)
    expect(days[0].items[0]).toMatchObject({
      name: 'Check in, code [code not shared]',
      notes: 'Ask for [code not shared]',
    })
    expect(shared.bookings?.[0].name).toBe('Flight [code not shared]')
    // No booking holds this number, so the app cannot know it is a code.
    expect(shared.body).toBe('Order number 99887766. Flight [code not shared]')
  })

  it('shares nothing of a code that is only in the notes by default', () => {
    expect(textOf(trip, NOTHING)).not.toContain('99887766')
  })

  it('gives a stop with a code in its id another id and keeps the link', () => {
    const { trip: shared, days } = buildSharedCopy(trip, NOTHING)
    const [stop] = days[0].items
    expect(stop.id).toMatch(/^code-not-shared-\d+$/)
    expect(shared.bookings?.[0].item_ids).toContain(stop.id)
  })

  it('is not in a link to a stop that is gone', () => {
    const next: FullTrip = {
      ...trip,
      booking_links: [
        ...(trip.booking_links ?? []),
        { booking_id: 'sample-flight-out', item_id: 'gone-example1' },
      ],
    }
    for (const switches of EACH_MIX) {
      expect(textOf(next, switches)).not.toContain('gone-example1')
    }
  })

  it('gives no id that the trip already has', () => {
    const next: FullTrip = {
      ...trip,
      items: trip.items.map((item, index) =>
        item.id === 'metro-to-hotel' || index === 5
          ? { ...item, id: `code-not-shared-${index === 5 ? 2 : 1}` }
          : item,
      ),
    }
    const { trip: shared, days } = buildSharedCopy(next, NOTHING)
    const ids = [
      shared.slug,
      ...days.flatMap((day) => day.items.map((item) => item.id)),
      ...(shared.bookings ?? []).map((booking) => booking.id),
    ]
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toContain('code-not-shared-1')
    expect(ids).toContain('code-not-shared-2')
  })

  it('stays in the text with the switch for booking codes', () => {
    const { days } = buildSharedCopy(trip, CODES)
    expect(days[0].items[0].name).toBe('Check in, code EXAMPLE3')
    expect(days[0].items[0].id).toBe('stop-example3')
  })
})
