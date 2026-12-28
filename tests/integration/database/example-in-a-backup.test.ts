// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { compareWithBackup } from '@/app/address-move'
import { BackupService } from '@/domains/trip-data/services/backup-service'
import { EXAMPLE_TRIP_ID } from '@/domains/trip/example-trip'
import { addExample } from '@/domains/trip/services/open-example'
import { openAppDatabase, type AppDatabase } from '@test/helpers/app-database'

/** Issue 518: nobody may lose what they put into the made-up trip. */
const NO_FILES = {
  listAttachmentPaths: () => Promise.resolve([]),
  readAttachment: () => Promise.reject(new Error('No file')),
  writeAttachment: () => Promise.resolve(),
  deleteAttachment: () => Promise.resolve(),
}
const serviceOf = ({ db }: AppDatabase) => new BackupService(db, NO_FILES)

let phone: AppDatabase
const changeStop = ({ db }: AppDatabase, name: string) =>
  db.execute(
    `UPDATE items SET name = ? WHERE id = (SELECT id FROM items LIMIT 1)`,
    [name],
  )
const names = async ({ db }: AppDatabase) =>
  (await db.execute('SELECT name FROM items')).map(({ name }) => name)

beforeEach(async () => {
  phone = await openAppDatabase()
  await addExample(phone.db, '2026-12-28')
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the made-up trip in a backup', () => {
  it('stays out while nobody changed it', async () => {
    expect((await compareWithBackup(phone.db, [])).count).toBe(0)
    await expect(serviceOf(phone).create()).rejects.toThrow(
      'There are no trips to back up.',
    )
  })

  it('goes in after a change, also into a phone that has its own example', async () => {
    await changeStop(phone, 'My own flight')
    expect((await compareWithBackup(phone.db, [])).count).toBe(1)
    const archive = await serviceOf(phone).create()

    const other = await openAppDatabase()
    await addExample(other.db, '2027-03-01')
    await serviceOf(other).restore(archive, () => Promise.resolve(true))
    expect(await names(other)).toContain('My own flight')
    expect(await other.db.execute('SELECT id FROM trips')).toEqual([
      { id: EXAMPLE_TRIP_ID },
    ])
  })
})
