import { describe, expect, it } from 'vitest'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import { destinationStatements } from '@/domains/trip/services/destination-statements'
import {
  changesOf,
  placeText,
  readPlace,
  toDraft,
} from '@/domains/trip/destination-drafts'

const LISBON = {
  id: 'lisbon',
  trip_id: 'trip',
  name: 'Lisbon',
  country: 'Portugal',
  lat: 38.7223,
  lng: -9.1393,
  sort_order: 0,
}

describe('the place of a destination, as a person types or copies it', () => {
  it.each([
    ['38.71, -9.14', 38.71, -9.14],
    ['38.71,-9.14', 38.71, -9.14],
    ['(35.71, 139.77)', 35.71, 139.77],
    ['38.71 \u22129.14', 38.71, -9.14],
    ['38,71; -9,14', 38.71, -9.14],
    ['38,71 -9,14', 38.71, -9.14],
    ['38.71° N, 9.14° W', 38.71, -9.14],
    ['33.86° S, 151.21° E', -33.86, 151.21],
  ])('reads %s', (text, lat, lng) => {
    expect(readPlace(text)).toEqual({ lat, lng })
  })

  it.each(['38.71', '38,71', 'Lisbon', '91, 0', '10, 181', '1, 2, 3', '0, 0'])(
    'refuses %s',
    (text) => expect(readPlace(text)).toBeNull(),
  )

  it('takes an empty text as no place', () => {
    expect(readPlace('  ')).toBeUndefined()
  })
})

describe('the changes in the list of destinations', () => {
  const before = [toDraft(LISBON), toDraft({ ...LISBON, id: 'porto' })]

  it('renames only the matching city and keeps the other values', () => {
    const days = [
      { id: 'one', cities: 'Lisbon' },
      { id: 'two', cities: [7, 'Lisbon', { name: 'Porto' }] },
      { id: 'three', cities: 7 },
    ] as unknown as PersistedDay[]
    const statements = destinationStatements('trip', days, {
      add: [],
      change: [],
      removeIds: [],
      renames: [{ from: 'Lisbon', to: 'Lisboa' }],
    })
    expect(statements.map(({ params }) => params)).toEqual([
      ['"Lisboa"', 'one', 'trip'],
      ['[7,"Lisboa",{"name":"Porto"}]', 'two', 'trip'],
    ])
  })

  it('are empty when the person changes nothing', () => {
    const none = { add: [], change: [], removeIds: [], renames: [] }
    expect(changesOf(before, before)).toEqual(none)
  })

  it('hold a new name with the exact old place', () => {
    const after = [{ ...before[0], name: ' Lisboa ' }, before[1]]
    const { id, lat, lng, country } = LISBON
    expect(changesOf(before, after)).toEqual({
      add: [],
      change: [{ id, name: 'Lisboa', country, lat, lng }],
      removeIds: [],
      renames: [{ from: 'Lisbon', to: 'Lisboa' }],
    })
  })

  it('hold a new and a removed destination', () => {
    const faro = { key: 'new', name: 'Faro', country: '', place: '' }
    expect(changesOf(before, [before[0], faro])).toEqual({
      add: [{ name: 'Faro' }],
      change: [],
      removeIds: ['porto'],
      renames: [],
    })
  })
})

describe('a place that a person took from the map', () => {
  it('has at most four places after the point, and reads as the same place', () => {
    const text = placeText({ lat: 37.015612345, lng: -7.9 })
    expect(text).toBe('37.0156, -7.9')
    expect(readPlace(text)).toEqual({ lat: 37.0156, lng: -7.9 })
  })
})
