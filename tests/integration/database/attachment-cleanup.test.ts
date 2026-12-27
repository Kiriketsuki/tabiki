// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
import { logger } from '@/shared/logger'
import { sampleDevice } from '@test/helpers/backup-device'
import { AttachmentService } from '@/domains/booking/services/AttachmentService'
import { cleanAttachments } from '@/domains/booking/services/attachment-cleanup'
import { BookingService } from '@/domains/booking/services/BookingService'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { BackupService } from '@/domains/trip-data/services/backup-service'
import {
  applyMergePlan,
  computeMergePlan,
} from '@/domains/trip-data/services/merge-service'
import { ExportService } from '@/domains/trip-data/services/export-service'
import { parseFolder } from '@/lib/trkip-format'

const ticket = 'sample-flight-out/ticket.pdf'
const thumb = 'sample-flight-out/thumb.png'
const trip = 'portugal-sample'

afterEach(() => vi.restoreAllMocks())

async function setup() {
  const device = await sampleDevice()
  const { files, db } = device
  vi.spyOn(
    AttachmentService.prototype,
    'listAttachmentPaths',
  ).mockImplementation(() => Promise.resolve([...files.keys()]))
  const remove = vi
    .spyOn(AttachmentService.prototype, 'deleteAttachment')
    .mockImplementation((path) => {
      files.delete(path)
      return Promise.resolve()
    })
  return { ...device, remove, bookings: new BookingService(db) }
}

it('keeps every file on startup if the database has lost all trips', async () => {
  const { db, sql, files, remove } = await setup()
  sql.exec('DELETE FROM trips')
  await cleanAttachments(db, { startup: true })
  expect(remove).not.toHaveBeenCalled()
  expect([...files.keys()]).toEqual([ticket, thumb])
})

it('removes the files when a person deletes the last trip', async () => {
  const { db, files } = await setup()
  const trips = new TripRepository(db)
  await trips.delete('second')
  expect([...files.keys()]).toEqual([ticket, thumb])
  await trips.delete(trip)
  expect(files.size).toBe(0)
})

it('logs a failed removal and continues with the other files', async () => {
  const { db, files, remove } = await setup()
  const log = vi.spyOn(logger, 'error').mockImplementation(() => {})
  files.set('old/one', new Blob(['first']))
  files.set('old/two', new Blob(['second']))
  const error = new Error('Busy')
  remove.mockRejectedValueOnce(error)
  await cleanAttachments(db, { startup: true })
  expect(log).toHaveBeenCalledExactlyOnceWith(
    'Could not remove an attachment.',
    error,
  )
  expect(files.has('old/one')).toBe(true)
  expect(files.has('old/two')).toBe(false)
})

it('checks file and thumbnail references across bookings before deleting a file', async () => {
  const { bookings, files, sql } = await setup()
  sql.exec(`INSERT INTO booking_attachments
    SELECT 'second-file', (SELECT id FROM bookings WHERE id != booking_id LIMIT 1), kind,filename,mime_type,
      'another/photo.png',file_path,size_bytes,created_at FROM booking_attachments`)
  files.set('another/photo.png', new Blob(['photo']))
  await bookings.deleteBooking('sample-flight-out')
  expect([...files.keys()].sort()).toEqual(['another/photo.png', ticket])
  await bookings.deleteAttachment('second-file')
  expect(files.size).toBe(0)
})

it('preserves recovery copies and removes old loose files after a trip delete', async () => {
  const { files, db, sql } = await setup()
  sql
    .prepare(
      "INSERT INTO _removed_rows(table_name,row,removed_at) VALUES ('booking_attachments',?,datetime('now'))",
    )
    .run(JSON.stringify({ file_path: 'older/photo', thumbnail_path: thumb }))
  files.set('older/photo', new Blob(['legacy']))
  files.set('old/loose', new Blob(['loose']))
  await new TripRepository(db).delete(trip)
  expect([...files.keys()].sort()).toEqual(['older/photo', thumb])
})

it('keeps the old attachment if a merge fails and removes it after commit', async () => {
  const { db, sql, files } = await setup()
  const find = (slug: string) => new TripRepository(db).findWithEverything(slug)
  const exportData = await new ExportService(find).exportTrip(trip)
  const data = parseFolder(new Map(exportData.files)).data!
  const file = data.trip.bookings?.find((b) => b.id === 'sample-flight-out')
    ?.attachments?.[0]
  if (!file) throw new Error('Sample file missing')
  Object.assign(file, { file_path: 'sample-flight-out/new.pdf' })
  files.set('sample-flight-out/new.pdf', new Blob(['new']))
  const plan = computeMergePlan(data, (await find(trip))!)
  sql.exec(
    "CREATE TRIGGER stop BEFORE UPDATE ON booking_attachments BEGIN SELECT RAISE(ABORT,'No room'); END",
  )
  await expect(applyMergePlan(plan, new Map(), db)).rejects.toThrow('No room')
  expect(files.has(ticket)).toBe(true)
  sql.exec('DROP TRIGGER stop')
  await applyMergePlan(plan, new Map(), db)
  expect(files.has(ticket)).toBe(false)
  expect(files.has(thumb)).toBe(true)
  expect(files.has('sample-flight-out/new.pdf')).toBe(true)
})

it('waits for the full backup before cleaning a deleted booking', async () => {
  const { db, files, bookings, remove } = await setup()
  const started = Promise.withResolvers<void>()
  const resume = Promise.withResolvers<void>()
  const service = new BackupService(db, {
    listAttachmentPaths: () => Promise.resolve([...files.keys()]),
    readAttachment: async (path) => {
      started.resolve()
      await resume.promise
      return files.get(path)!
    },
    writeAttachment: vi.fn(),
    deleteAttachment: vi.fn(),
  })
  const backup = service.create()
  await started.promise
  const deletion = bookings.deleteBooking('sample-flight-out')
  await new Promise<void>((resolve) => setImmediate(resolve))
  expect(remove).not.toHaveBeenCalled()
  resume.resolve()
  await backup
  await deletion
  expect(files.size).toBe(0)
})

it('waits through the restore question and removes the replaced file after commit', async () => {
  const { db, files, backup, remove } = await setup()
  const archive = await backup.create()
  files.set(ticket, new Blob(['old']))
  const started = Promise.withResolvers<void>()
  const resume = Promise.withResolvers<void>()
  const restoring = backup.restore(archive, async () => {
    started.resolve()
    await resume.promise
    return true
  })
  await started.promise
  files.set('old/loose', new Blob(['old']))
  const deletion = cleanAttachments(db)
  await new Promise<void>((resolve) => setImmediate(resolve))
  expect(remove).not.toHaveBeenCalled()
  resume.resolve()
  await restoring
  await deletion
  expect(files.has(ticket)).toBe(false)
  expect(files.has(thumb)).toBe(true)
  expect(files.size).toBe(2)
})

it('keeps every file when the reference check fails and retries later', async () => {
  const { db, files, remove } = await setup()
  files.set('old/loose', new Blob(['old']))
  const log = vi.spyOn(logger, 'error').mockImplementation(() => {})
  const error = new Error('Busy')
  vi.spyOn(db, 'execute').mockRejectedValueOnce(error)
  await cleanAttachments(db)
  expect(log).toHaveBeenCalledExactlyOnceWith(
    'Could not check attachment references.',
    error,
  )
  expect(remove).not.toHaveBeenCalled()
  await cleanAttachments(db)
  expect([...files.keys()]).toEqual([ticket, thumb])
})

it('does not delete a file that still has a row when a restore fails', async () => {
  const { files, sql, backup, snapshot } = await setup()
  const archive = await backup.create()
  files.set(ticket, new Blob(['local']))
  sql.exec(
    "CREATE TRIGGER stop BEFORE INSERT ON trips BEGIN SELECT RAISE(ABORT,'No room'); END",
  )
  const before = await snapshot()
  await expect(backup.restore(archive, () => true)).rejects.toThrow('No room')
  expect(await snapshot()).toEqual(before)
})

it('removes the new file if the database refuses its row', async () => {
  const { files, sql, bookings } = await setup()
  vi.spyOn(AttachmentService.prototype, 'writeAttachment').mockImplementation(
    (path, blob) => {
      files.set(path, blob)
      return Promise.resolve()
    },
  )
  sql.exec(
    "CREATE TRIGGER stop BEFORE INSERT ON booking_attachments BEGIN SELECT RAISE(ABORT,'No room'); END",
  )
  await expect(
    bookings.addAttachment('sample-flight-out', {
      kind: 'photo',
      file: new File(['new'], 'new.jpg'),
    }),
  ).rejects.toThrow('No room')
  expect([...files.keys()]).toEqual([ticket, thumb])
})

it('keeps the old booking and files if the phone refuses the new file', async () => {
  const { bookings, snapshot } = await setup()
  vi.spyOn(
    AttachmentService.prototype,
    'writeAttachment',
  ).mockRejectedValueOnce(new Error('No room'))
  const before = await snapshot()
  await expect(
    bookings.addAttachment('sample-flight-out', {
      kind: 'photo',
      file: new File(['new'], 'new.jpg'),
    }),
  ).rejects.toThrow('No room')
  expect(await snapshot()).toEqual(before)
})
