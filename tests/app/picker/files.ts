/** The only files that these tests put into Downloads or Files. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import type { DatabaseSync } from 'node:sqlite'
import { zipSample } from '../../helpers/real-database'

const ticket = () => readFileSync('tests/fixtures/UniJIS-UTF16-H.pdf')

export function pickerFiles() {
  return {
    'trip.trkip': readFileSync('tests/fixtures/portugal-sample/trip.trkip'),
    'week.zip': zipSample((_name, content) => content),
    'ticket.pdf': ticket(),
  }
}

/** The page can show the file name even when a stop lost the file. Read the disk. */
export function checkImport(db: DatabaseSync, read: (path: string) => Buffer) {
  const rows = (query: string) => db.prepare(query).all().map(Object.values)
  assert.deepEqual(rows('SELECT id FROM trips'), [['portugal-sample']])
  assert.deepEqual(rows('SELECT count(*) FROM days'), [[7]])
  assert.deepEqual(rows('SELECT count(*) FROM items'), [[40]])
  const records = rows(
    'SELECT booking_id, filename, file_path, size_bytes FROM booking_attachments',
  )
  assert.equal(records.length, 1)
  const [[booking, name, path, length]] = records
  assert.equal(booking, 'sample-flight-out')
  assert.equal(name, 'ticket.pdf')
  assert(
    typeof path === 'string' &&
      /^sample-flight-out\/[a-zA-Z0-9_-]+\.pdf$/.test(path),
  )
  const expected = ticket()
  assert.equal(length, expected.length)
  assert(read(path).equals(expected), 'The ticket has different bytes.')
}
