// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { readTables, differences } from '@test/helpers/database-changes'
import { device } from '@test/helpers/backup-device'
import { filledBackup } from '@test/helpers/filled-trip'
import { AttachmentService } from '@/domains/booking/services/AttachmentService'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { ExportService } from '@/domains/trip-data/services/export-service'
import { ImportService } from '@/domains/trip-data/services/import-service'
import { parseFolder } from '@/lib/trkip-format'

const id = 'portugal-sample'

it('keeps the other fields when a replacement file changes the name of one stop', async () => {
  const phone = await device()
  try {
    await phone.backup.restore(await filledBackup(), () => true)
    vi.spyOn(
      AttachmentService.prototype,
      'listAttachmentPaths',
    ).mockImplementation(() => Promise.resolve([...phone.files.keys()]))
    vi.spyOn(
      AttachmentService.prototype,
      'deleteAttachment',
    ).mockImplementation((path) => {
      phone.files.delete(path)
      return Promise.resolve()
    })
    const find = (slug: string) =>
      new TripRepository(phone.db).findWithEverything(slug)
    const exported = await new ExportService(find).exportTrip(id)
    const changed = new Map(
      [...exported.files].map(([name, text]) => [
        name,
        text.replace('Arrive in Lisbon on EX101', 'Land in Lisbon'),
      ]),
    )
    const folder = parseFolder(changed)
    expect(folder.validation.errors).toEqual([])
    const expected = readTables(phone.sql)
    const files = new Map(phone.files)
    const service = new ImportService(phone.db, find, () =>
      Promise.resolve(true),
    )
    await service.replaceTrip(id, folder.data!)
    expected.items['arrive-lisbon'].name = 'Land in Lisbon'
    expect(differences(expected, readTables(phone.sql))).toEqual([])
    expect(phone.files).toEqual(files)
  } finally {
    vi.restoreAllMocks()
    phone.sql.close()
  }
})
