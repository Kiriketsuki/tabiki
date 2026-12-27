// @vitest-environment node
import { expect, it } from 'vitest'
import { device, sampleDevice } from '@test/helpers/backup-device'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { requireUnchanged } from '@/domains/trip-data/services/unchanged-trip'

const id = 'portugal-sample'

it('keeps the other trip and its Undo copy, then accepts the deleted trip again', async () => {
  const phone = await sampleDevice()
  const trips = new TripRepository(phone.db)
  const preview = await trips.findWithEverything(id)
  const other = await trips.findWithEverything('second')
  phone.sql.exec(`INSERT INTO plan_snapshots
    SELECT id, 'undo', 'Move', '2027-05-13', '[]', '[]' FROM trips`)
  const archive = await phone.backup.createForTrip(id)
  const copy = await device()
  expect(await copy.backup.restore(archive, () => true)).toBe(1)
  expect(copy.records().trips.map((row) => row.id)).toEqual([id])
  expect(await copy.snapshot()).toMatchObject({
    files: (await phone.snapshot()).files,
  })
  await trips.delete(id, requireUnchanged(preview!))
  expect(await trips.findWithEverything(id)).toBeNull()
  expect(await trips.findWithEverything('second')).toEqual(other)
  expect(phone.sql.prepare('SELECT trip_id FROM plan_snapshots').all()).toEqual(
    [{ trip_id: 'second' }],
  )
  for (const [table, rows] of Object.entries(phone.records())) {
    if (table !== 'trips' && table !== 'exchange_rate_cache')
      expect(rows, table).toEqual([])
  }
  expect(await phone.backup.restore(archive, () => true)).toBe(1)
  expect(await trips.findWithEverything(id)).toEqual(preview)
})

it('refuses to delete a trip that changed while the question was open', async () => {
  const phone = await sampleDevice()
  const trips = new TripRepository(phone.db)
  const preview = await trips.findWithEverything(id)
  phone.sql.exec("UPDATE items SET name='New stop' WHERE id='arrive-lisbon'")
  const before = await phone.snapshot()
  await expect(trips.delete(id, requireUnchanged(preview!))).rejects.toThrow(
    'trip changed',
  )
  expect(await phone.snapshot()).toEqual(before)
})

it('does not offer an incomplete copy when a file is missing', async () => {
  const phone = await sampleDevice()
  phone.files.clear()
  await expect(phone.backup.createForTrip(id)).rejects.toThrow()
  expect(phone.records().trips).toHaveLength(2)
})
