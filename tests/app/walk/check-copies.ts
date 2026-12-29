export type Copies = 'original' | 'edited' | 'second' | 'none'

interface Storage {
  rows(sql: string): Promise<readonly (readonly unknown[])[]>
  paths(): Promise<string[]>
  get(path: string): Promise<Blob | undefined>
}

function same(actual: unknown, expected: unknown, what: string) {
  if (JSON.stringify(actual) !== JSON.stringify(expected))
    throw new Error('Wrong ' + what)
}

const letters = (text: string) => [...new TextEncoder().encode(text)]

/** Read the phone after the page says that the change finished. */
export async function checkCopies(left: Copies, files: Storage) {
  const edited = left === 'edited'
  const codes = [
    ['second', 'other-flight', edited ? 'EXAMPLE5' : 'EXAMPLE4'],
    ['portugal-sample', 'sample-flight-out', 'EXAMPLE1'],
    ['portugal-sample', 'sample-hotel-lisbon', 'EXAMPLE2'],
    ['portugal-sample', 'sample-hotel-porto', 'EXAMPLE3'],
  ]
  const attachments = [
    {
      booking: 'other-flight',
      ticket: letters(edited ? 'edit' : 'keep'),
      picture: letters(edited ? 'photo' : 'small'),
    },
    {
      booking: 'sample-flight-out',
      ticket: [0, 128, 255],
      picture: letters('thumbnail'),
    },
  ]

  const trips =
    left === 'none'
      ? []
      : left === 'second'
        ? ['second']
        : ['portugal-sample', 'second']
  same(
    (await files.rows('SELECT id FROM trips ORDER BY id')).flat(),
    trips,
    'trips',
  )
  same(await files.rows('PRAGMA foreign_key_check'), [], 'links between rows')
  same(
    await files.rows(
      'SELECT trip_id, id, confirmation_code FROM bookings ORDER BY id',
    ),
    codes.slice(0, trips.length === 2 ? 4 : trips.length),
    'booking codes',
  )
  same(
    await files.rows(
      'SELECT (SELECT count(*) FROM days), (SELECT count(*) FROM items)',
    ),
    trips.length === 2 ? [[7, 40]] : [[0, 0]],
    'days and stops',
  )
  const rows = await files.rows(
    'SELECT booking_id, file_path, thumbnail_path FROM booking_attachments ORDER BY booking_id',
  )
  same(rows.length, trips.length, 'number of tickets')
  const paths: string[] = []
  async function check(path: unknown, bytes: number[], kind: string) {
    if (typeof path !== 'string') throw new Error('Missing path for ' + kind)
    const file = await files.get(path)
    if (!file) throw new Error('Missing ' + kind)
    same([...new Uint8Array(await file.arrayBuffer())], bytes, kind)
    paths.push(path)
  }
  for (const [i, [booking, file, thumbnail]] of rows.entries()) {
    const expected = attachments[i]
    same(booking, expected.booking, 'booking for a ticket')
    await check(file, expected.ticket, 'ticket')
    await check(thumbnail, expected.picture, 'small picture')
  }
  // The rows cannot tell us about an extra file on the disk.
  same((await files.paths()).sort(), paths.sort(), 'files on the phone')
}
