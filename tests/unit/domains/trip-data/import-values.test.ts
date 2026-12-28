import { expect, it } from 'vitest'
import { parseFolder } from '@/lib/trkip-format'
import { useImportFlow } from '@/domains/trip-data/composables/use-import-flow'
import { readSampleFiles } from '@test/helpers/app-database'

it('keeps simple words and the original lists that belong in the trip', () => {
  const files = readSampleFiles()
  files.set(
    'trip.trkip',
    files
      .get('trip.trkip')!
      .replace('country: PT', 'country: [PT, Portugal]')
      .replace('EXAMPLE1', '[ABC, 7, true, DEF]')
      .replace("provider: 'Example Air'", 'provider: [Example, Air]')
      .replace("date_start: '2027-05-10'", "date_start: ['2027-05-10']")
      .replace('cost_amount: 240', "cost_amount: '0'")
      .replace('cost_currency: EUR', 'cost_currency: [EUR]')
      .replace("flight_number: 'EX101'", 'flight_number: [EX, 101]'),
  )
  files.set(
    'day-1.trkip',
    files
      .get('day-1.trkip')!
      .replace("title: 'Arrive in Lisbon'", 'title: [Lisbon, Day 1]')
      .replace('  - Lisbon', '  - Lisbon\n  - {name: Porto}')
      .replace('duration: 50', "duration: '50'")
      .replace(
        'category: flight',
        'category: [flight, train]\n    notes: [A, B]',
      )
      .replace(
        "name: 'Lisbon Airport'",
        "name: 'Lisbon Airport'\n      address: [T1, Gate 5]",
      ),
  )
  const { data, validation } = parseFolder(files)
  expect(validation).toEqual({ errors: [], warnings: [] })
  expect(data?.trip.destinations[0].country).toBe('PT, Portugal')
  expect(data?.trip.bookings?.[0]).toMatchObject({
    confirmation_code: 'ABC, 7, true, DEF',
    provider: 'Example, Air',
    date_start: '2027-05-10',
    cost_amount: 0,
    cost_currency: 'EUR',
    details: { flight_number: ['EX', 101] },
  })
  expect(data?.days[0]).toMatchObject({
    title: 'Lisbon, Day 1',
    cities: ['Lisbon', { name: 'Porto' }],
  })
  expect(data?.days[0].items[0]).toMatchObject({
    duration: 50,
    category: 'flight, train',
    location: { address: 'T1, Gate 5' },
    notes: ['A', 'B'],
  })
})

it('names the file and each unreadable line before the import', () => {
  const files = readSampleFiles()
  files.set(
    'trip.trkip',
    files
      .get('trip.trkip')!
      .replace('EXAMPLE1', '[ABC, {gate: 7}, DEF]')
      .replace("provider: 'Example Air'", 'provider: {airline: Example}')
      .replace("date_end: '2027-05-10'", 'date_end: [[tomorrow]]')
      .replace('cost_amount: 240', 'cost_amount: .inf'),
  )
  files.set(
    'day-1.trkip',
    files
      .get('day-1.trkip')!
      .replace('duration: 50', 'duration: [30, 40]')
      .replace('category: flight', 'category: {flight: true}'),
  )
  const flow = useImportFlow()
  flow.setInputData(files)
  expect(flow.canAdvance.value).toBe(true)
  const warnings = flow.validationResult.value?.warnings ?? []
  expect(warnings).toHaveLength(6)
  for (const { file, line, message } of warnings) {
    expect(message).toContain(`line ${line}.`)
    expect(files.get(file!)!.split('\n')[line! - 1]).toMatch(
      /ABC|airline: Example|tomorrow|\.inf|30, 40|flight: true/,
    )
  }
  const flight = flow.parsedFolder.value?.trip.bookings?.[0]
  expect(flight?.confirmation_code).toBe('ABC, DEF')
  expect(flight?.provider).toBeUndefined()
  expect(flight?.date_end).toBeUndefined()
  expect(flight?.cost_amount).toBeUndefined()
  const stop = flow.parsedFolder.value?.days[0].items[0]
  expect(stop?.duration).toBeUndefined()
  expect(stop?.category).toBeUndefined()
})

it('leaves out an unreadable stop price and a booking choice', () => {
  const files = readSampleFiles()
  files.set(
    'day-1.trkip',
    files
      .get('day-1.trkip')!
      .replace('amount: 0', 'amount: [200, 300]')
      .replace('booked: true', 'booked: [false, true]'),
  )
  const { data, validation } = parseFolder(files)
  expect(validation.errors).toEqual([])
  expect(validation.warnings.map(({ line }) => line).sort()).toEqual([22, 25])
  expect(data?.days[0].items[0].cost).toBeUndefined()
  expect(data?.days[0].items[0].booked).toBeUndefined()
})

it('keeps the name of a file but does not make a path from a list', () => {
  const files = readSampleFiles()
  const attachments = `    attachments:
      - id: 5
        kind: document
        filename: [Ticket, Lisbon.pdf]
        mime_type: application/pdf
        size_bytes: '50'
        file_path: ticket.pdf
      - id: other
        kind: document
        filename: Other.pdf
        mime_type: application/pdf
        size_bytes: 20
        file_path: [one.pdf, two.pdf]`
  const text = files
    .get('trip.trkip')!
    .replace('    details:', attachments + '\n    details:')
  const { data, validation } = parseFolder(files.set('trip.trkip', text))
  expect(validation.errors).toEqual([])
  expect(validation.warnings).toHaveLength(1)
  expect(text.split('\n')[validation.warnings[0].line! - 1]).toContain(
    'two.pdf',
  )
  expect(data?.trip.bookings?.[0].attachments).toEqual([
    {
      id: '5',
      kind: 'document',
      filename: 'Ticket, Lisbon.pdf',
      mime_type: 'application/pdf',
      size_bytes: 50,
      file_path: 'ticket.pdf',
    },
  ])
})
