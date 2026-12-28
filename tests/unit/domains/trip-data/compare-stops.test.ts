import { describe, expect, it } from 'vitest'
import type { Item } from '@/lib/trkip-format'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import {
  changedFields,
  compareStops,
  equalIds,
} from '@/domains/trip-data/services/compare-stops'
import {
  countText,
  dayTexts,
  differenceTexts,
} from '@/domains/trip-data/services/merge-words'
import type { DayConflict } from '@/domains/trip-data/types/import-types'

const FULL: Item = {
  id: 'museum',
  type: 'activity',
  name: 'Museum',
  time_start: '09:00',
  time_end: '10:00',
  location: { name: 'Museum', address: 'Rua 1', lat: 38.7, lng: -9.1 },
  cost: { amount: 1200, currency: 'EUR' },
  category: 'art',
  booked: true,
  notes: 'Bring a coat',
}

const own = (change: Partial<Item> = {}, sort_order = 0): PersistedItem => ({
  ...FULL,
  ...change,
  day_id: 'day',
  sort_order,
})
const file = (change: Partial<Item> = {}): Item => ({ ...FULL, ...change })
const names = (id: string): Partial<Item> => ({ id, name: id })

describe('An equal stop', () => {
  it('has the same content, and its ID and its position do not count', () => {
    expect(changedFields(own({}, 5), file({ id: 'other' }))).toEqual([])
    expect([...equalIds([own({}, 5)], [file({ id: 'other' })])]).toEqual([
      ['other', 'museum'],
    ])
  })

  it.each<[string, Partial<Item>]>([
    ['name', { name: 'Gallery' }],
    ['time_start', { time_start: '09:30' }],
    ['time_end', { time_end: undefined }],
    ['type', { type: 'meal' }],
    ['duration', { duration: 30 }],
    ['category', { category: 'history' }],
    ['location', { location: { ...FULL.location!, name: 'Gallery' } }],
    ['location', { location: { ...FULL.location!, address: 'Rua 2' } }],
    ['location', { location: { ...FULL.location!, lat: 38.8 } }],
    ['cost', { cost: { amount: 1300, currency: 'EUR' } }],
    ['cost', { cost: { amount: 1200, currency: 'USD' } }],
    ['cost', { cost: undefined }],
    ['notes', { notes: 'Bring a hat' }],
    ['booked', { booked: false }],
    ['skipped', { skipped: true }],
    ['fixed', { fixed: false }],
    ['from_a_later_version', { from_a_later_version: 1 }],
  ])('has the same %s', (field, change) => {
    expect(changedFields(own(), file(change))).toEqual([field])
    expect(equalIds([own()], [file(change)]).size).toBe(0)
  })

  it('can say "nothing" in another way', () => {
    const empty = { notes: undefined, booked: undefined, location: undefined }
    const noPlace = { name: '', lat: 0, lng: 0, place_id: 'x' }
    expect(
      changedFields(
        own(empty),
        file({ notes: '', booked: false, skipped: false, location: noPlace }),
      ),
    ).toEqual([])
  })
})

describe('The two sides of a day', () => {
  const words = (yours: PersistedItem[], incoming: Item[]) =>
    compareStops(yours, incoming).map(
      (row) =>
        `${row.isSame ? 'same' : 'different'} ${row.yours?.id ?? '-'} ${row.incoming?.id ?? '-'}`,
    )

  it('make one line of a stop that changed', () => {
    expect(words([own()], [file({ name: 'Gallery' })])).toEqual([
      'different museum museum',
    ])
    expect(words([own()], [file({ id: 'new', cost: undefined })])).toEqual([
      'different museum new',
    ])
  })

  it('keep the order, and a new stop follows the one before it', () => {
    expect(
      words(
        [own(names('a')), own(names('b')), own(names('c'))],
        [
          file(names('first')),
          file(names('a')),
          file(names('x')),
          file(names('y')),
          file(names('c')),
        ],
      ),
    ).toEqual([
      'different - first',
      'same a a',
      'different - x',
      'different - y',
      'different b -',
      'same c c',
    ])
  })

  it('pair each stop once when a side has it twice', () => {
    expect(words([own()], [file(), file({ id: 'twice' })])).toEqual([
      'same museum museum',
      'different - twice',
    ])
  })

  it('prefer the equal stop to the one with the same ID', () => {
    expect(
      words(
        [own({ id: 'a', name: 'Lunch' }), own({ id: 'b', name: 'Dinner' })],
        [file({ id: 'a', name: 'Dinner' })],
      ),
    ).toEqual(['different a -', 'same b a'])
  })
})

describe('The words of the comparison', () => {
  it.each([
    [34, 2, '34 stops are the same. 2 are different.'],
    [1, 1, '1 stop is the same. 1 is different.'],
    [0, 3, 'No stop is the same. 3 are different.'],
    [40, 0, '40 stops are the same. No stop is different.'],
  ])('count %i equal and %i different stops', (same, different, text) => {
    expect(countText(same, different)).toBe(text)
  })

  it('say what the line of a stop does not show', () => {
    const other = file({ cost: undefined, notes: undefined, skipped: true })
    expect(differenceTexts(own(), other)).toEqual([
      '€12',
      'Bring a coat',
      'Not skipped',
    ])
    expect(differenceTexts(other, own())).toEqual([
      'Skipped',
      'No price',
      'No note',
    ])
    expect(differenceTexts(own())).toEqual([])
  })

  it('show the point of a place whose words are the same', () => {
    const moved = file({ location: { ...FULL.location!, lat: 38.8 } })
    expect(differenceTexts(moved, own())).toEqual([
      'Museum, Rua 1 (38.8, -9.1)',
    ])
  })

  it('compares city names even when a file gives one name or a number', () => {
    for (const cities of ['Lisbon', [7, 'Lisbon', { name: 'Porto' }], 7]) {
      const conflict = {
        existingDay: { cities: cities === 7 ? [] : ['Lisbon'] },
        incomingDay: { cities },
      } as unknown as DayConflict
      expect(dayTexts(conflict)).toEqual([])
    }
    const withoutNames = {
      existingDay: { cities: ['Lisbon'] },
      incomingDay: { cities: [{ name: 'Porto' }] },
    } as unknown as DayConflict
    expect(dayTexts(withoutNames)).toEqual([
      'The file has no cities for this day.',
    ])
  })

  it('name what else is different on the day', () => {
    const conflict = {
      existingDay: { title: 'Lisbon', body: 'Mine', cities: ['Lisbon'] },
      incomingDay: { title: 'Old town', body: '', cities: ['Lisbon'] },
    } as unknown as DayConflict
    expect(dayTexts(conflict)).toEqual([
      'The file has the title "Old town".',
      'The file has no notes for this day.',
    ])
  })
})
