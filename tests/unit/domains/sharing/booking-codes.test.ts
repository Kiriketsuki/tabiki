import { describe, expect, it } from 'vitest'
import type { PersistedBooking } from '@/domains/booking/models/persisted'
import {
  createCodeFilter,
  findCodeLines,
} from '@/domains/sharing/services/booking-codes'

const filterFor = (...codes: (string | undefined)[]) =>
  createCodeFilter(
    codes.map((confirmation_code) => ({
      confirmation_code,
    })) as PersistedBooking[],
  )

describe('createCodeFilter', () => {
  it.each([
    ['Flight ABC123', 'Flight [code not shared]'],
    ['Flight abc123.', 'Flight [code not shared].'],
    ['PNR:ABC 123', 'PNR:[code not shared]'],
    ['ABC-123 and ABC123', '[code not shared] and [code not shared]'],
    ['refABC123', 'ref[code not shared]'],
    ['ABC124', 'ABC124'],
  ])('turns "%s" into "%s"', (text, expected) => {
    expect(filterFor('ABC123')(text)).toBe(expected)
  })

  it('finds a code that the booking holds with other signs', () => {
    expect(filterFor('ABC-123')('Code ABC123')).toBe('Code [code not shared]')
  })

  it.each(['EXA - MP1', 'exa  -  mp1', 'EXAMP1', 'EXA-MP1'])(
    'finds the code "EXA - MP1" in the text "%s"',
    (text) => {
      expect(filterFor('EXA - MP1')(`Arrive ${text}`)).toBe(
        'Arrive [code not shared]',
      )
    },
  )

  it('finds a short code with spaces around a dash', () => {
    expect(filterFor('A - 12')('Gate A - 12')).toBe('Gate [code not shared]')
  })

  it('finds each code of a field with two codes or a word', () => {
    const filter = filterFor('ABC123 / DEF456', 'Room 7 GHI789')
    expect(filter('DEF456, ABC123, GHI789, Room')).toBe(
      '[code not shared], [code not shared], [code not shared], Room',
    )
  })

  it('takes a long code out as a whole', () => {
    expect(filterFor('ABC1', 'ABC1234')('ABC1234')).toBe('[code not shared]')
  })

  it('ignores a code with fewer than four characters', () => {
    expect(filterFor('A1', '12 ', '', undefined)('Room 12, A1')).toBe(
      'Room 12, A1',
    )
  })

  it('takes signs in a code as plain text', () => {
    expect(filterFor('A.1*')('A.1* and Ab1c')).toBe(
      '[code not shared] and Ab1c',
    )
  })
})

describe('findCodeLines', () => {
  it.each([
    'Hotel X7K2PQ',
    'AB-12345 at the desk',
    'Museum 12345678',
    'Call 555 0100 22',
    'Order number: see mail',
    'booking reference below',
    'Reservation no. 12',
    'pnr is with Sam',
    'The PIN is 4821',
    'pin code 4821',
    'https://example.com/b/a1b2c3d4',
  ])('finds "%s"', (line) => {
    expect(findCodeLines(`Pack light\n  ${line}  \r\nBuy water`)).toEqual([
      line,
    ])
  })

  it.each([
    '',
    'Lunch at 12:30, dinner at 19:45',
    '2027-05-10 to 2027-05-16',
    'Back on 16.05.2027 at 09:10',
    'Drop a pin on the map',
    'Tram 28 to Alfama, 3 EUR',
    'Confirmation of the plan comes later',
    'Ask for a table for 12 people',
  ])('does not ask about "%s"', (line) => {
    expect(findCodeLines(line)).toEqual([])
  })
})
