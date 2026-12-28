// @vitest-environment node
import { expect, it } from 'vitest'
import {
  applyMergePlan,
  computeMergePlan,
} from '@/domains/trip-data/services/merge-service'
import { readSampleFiles } from '@test/helpers/app-database'
import { device } from '@test/helpers/backup-device'
import { importService } from '@test/helpers/full-sample-trip'

it('saves the lines of booking notes and names each line it skips', async () => {
  const files = readSampleFiles()
  files.set(
    'trip.trkip',
    files
      .get('trip.trkip')!
      .replace(
        'EXAMPLE1',
        'EXAMPLE1\n    notes: [East door, 7, true, Upstairs]',
      )
      .replace('EXAMPLE2', 'EXAMPLE2\n    notes: [First, {by: Window}, Last]')
      .replace('EXAMPLE3', 'EXAMPLE3\n    notes: [{by: Door}, [Window]]'),
  )
  const phone = await device()
  try {
    const result = await importService(phone.db).importTrip(files)
    expect(result.status).toBe('success')
    if (result.status !== 'success') return
    expect(result.warnings.map((issue) => issue.message)).toEqual([
      'Tabiki will skip line 2 in the notes for "Sample House Lisbon".',
      'Tabiki will skip lines 1 and 2 in the notes for "Sample House Porto".',
    ])
    const notes = phone.sql.prepare('SELECT notes FROM bookings WHERE id = ?')
    expect(notes.get('sample-flight-out')?.notes).toBe(
      'East door\n7\ntrue\nUpstairs',
    )
    expect(notes.get('sample-hotel-lisbon')?.notes).toBe('First\nLast')
    expect(notes.get('sample-hotel-porto')?.notes).toBeNull()
  } finally {
    phone.sql.close()
  }
})

it('keeps the saved note when the next trip file has no readable line', async () => {
  const phone = await device()
  try {
    const service = importService(phone.db)
    const files = readSampleFiles()
    const trip = files.get('trip.trkip')!
    files.set(
      'trip.trkip',
      trip.replace('EXAMPLE1', 'EXAMPLE1\n    notes: East door'),
    )
    expect((await service.importTrip(files)).status).toBe('success')
    files.set(
      'trip.trkip',
      trip
        .replace('EXAMPLE1', 'EXAMPLE1\n    notes: {by: Window}')
        .replace('EXAMPLE2', 'EXAMPLE2\n    notes: [Room, 17]'),
    )
    const update = await service.importTrip(files)
    expect(update.status).toBe('conflict')
    if (update.status !== 'conflict') return
    expect(update.warnings.map((issue) => issue.message)).toContain(
      'Tabiki will skip line 1 in the notes for "Flight to Lisbon".',
    )
    await applyMergePlan(
      computeMergePlan(update.incoming, update.existing),
      new Map(),
      phone.db,
    )
    const notes = phone.sql.prepare('SELECT notes FROM bookings WHERE id = ?')
    expect(notes.get('sample-flight-out')?.notes).toBe('East door')
    expect(notes.get('sample-hotel-lisbon')?.notes).toBe('Room\n17')
  } finally {
    phone.sql.close()
  }
})
