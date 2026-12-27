import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { explainTripFiles } from '@/domains/trip-data/services/trip-file-words'
import { parseFolder } from '@/lib/trkip-format'

const TRIP = `---
type: trip
format_version: '1.0'
name: Sample trip
slug: sample-trip
start_date: '2027-05-10'
end_date: '2027-05-11'
home_currency: EUR
destinations: []
---
`

const DAY = `---
type: day
format_version: '1.0'
trip: sample-trip
date: '2027-05-10'
day_number: 1
items:
  - id: tower
    type: activity
    name: Tower
    time_start: '09:00'
    cost: { amount: 100, currency: EUR }
    location: { name: Tower square }
---
`

type Change = readonly [from: string | RegExp, to: string]

function explain(files: Record<string, string>) {
  const { errors, warnings } = explainTripFiles(
    parseFolder(new Map(Object.entries(files))).validation,
  )
  return [...errors, ...warnings].map((issue) => issue.message)
}

let log: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  log = vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => log.mockRestore())

describe('the words for a problem in a trip file', () => {
  it('says nothing about a good trip', () => {
    expect(explain({ 'trip.trkip': TRIP, 'day-1.trkip': DAY })).toEqual([])
    expect(log).not.toHaveBeenCalled()
  })

  it.each<[Change, string]>([
    [['name: Sample trip', 'name:'], 'The name of the trip is missing.'],
    [
      ['slug: sample-trip', ''],
      'The short name of the trip is missing. Add a line with "slug".',
    ],
    [
      [/start_date.*/, "start_date: '10 May'"],
      'The first day of the trip must look like 2027-05-10.',
    ],
    [[/end_date.*/, ''], 'The last day of the trip is missing.'],
    [
      [/end_date.*/, "end_date: '2027-05-01'"],
      'The trip ends before it starts.',
    ],
    [
      ['EUR', 'EURO'],
      'Tabiki does not know the currency "EURO". Use a code such as EUR.',
    ],
    [
      ["'1.0'", "'9.0'"],
      'This file comes from another version of Tabiki. Check the trip well.',
    ],
    [
      [/format_version.*/, ''],
      'The first part of this file is not complete. Export the trip again.',
    ],
    [
      ['destinations: []', 'destinations: Lisbon'],
      'Tabiki cannot read the destinations of this trip.',
    ],
    [
      ['destinations: []', 'destinations: [{ name: Lisbon, lat: north }]'],
      'The latitude of a destination must be a number.',
    ],
    [
      ['destinations: []', 'destinations: []\nmood: happy'],
      'Tabiki does not know "mood". It keeps the text.',
    ],
    [
      ['destinations: []', 'destinations: []\nstatus: maybe'],
      'Tabiki does not know the stage "maybe" of the trip.',
    ],
    [['name: Sample', 'name: a: b'], 'Tabiki cannot read line 4 of this file.'],
    [
      [/^---/, ''],
      'This is not a trip file. A trip file starts and ends its first part with the line "---".',
    ],
  ])('trip with %j', ([from, to], message) => {
    const messages = explain({ 'trip.trkip': TRIP.replace(from, to) })
    expect(messages).toContain(message)
  })

  it.each<[Change, string]>([
    [['name: Tower\n', '\n'], 'The name of a stop is missing.'],
    [
      ['type: activity', 'type: dance'],
      'Tabiki does not know the kind of stop "dance".',
    ],
    [['09:00', '9 am'], 'The time "9 am" must look like 09:30.'],
    [['amount: 100', 'amount: many'], 'A price must be a number.'],
    [['amount: 100', 'amount: 1.5'], 'A price must be a whole number.'],
    [['100, currency: EUR', '100'], 'The currency of a price is missing.'],
    [
      ['day_number: 1', 'day_number: 0'],
      'The number of the day must be a whole number from 1.',
    ],
    [
      ['trip: sample-trip', ''],
      'The day does not say to which trip it belongs. Add a line with "trip".',
    ],
    [
      ['type: day', 'type: note'],
      'Tabiki left out day-1.trkip, because it is no trip and no day.',
    ],
    [
      ['items:', 'items:\n  - { id: tower, type: activity, name: Hill }'],
      'Two stops of one day have the same id: tower.',
    ],
  ])('day with %j', ([from, to], message) => {
    const messages = explain({
      'trip.trkip': TRIP,
      'day-1.trkip': DAY.replace(from, to),
    })
    expect(messages).toContain(message)
  })

  it('names the file that wins when there are two trips', () => {
    expect(explain({ 'a.trkip': TRIP, 'b.trkip': TRIP })).toEqual([
      'There are two trips. Tabiki uses b.trkip.',
    ])
  })

  it('asks for the file with the trip', () => {
    expect(explain({ 'day-1.trkip': DAY })).toEqual([
      'The file with the trip is missing. Add "trip.trkip".',
    ])
  })

  it('keeps the code and the technical message in the log', () => {
    explain({ 'day-1.trkip': DAY })
    expect(log).toHaveBeenCalledWith('[import] The trip files have problems', [
      expect.objectContaining({
        code: 'MISSING_TRIP',
        message: 'No valid trip file found in folder',
      }),
    ])
  })
})
