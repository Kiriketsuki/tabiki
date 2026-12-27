// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import { unzipSync, strFromU8, zipSync, strToU8 } from 'fflate'
import { device, sampleDevice } from '@test/helpers/backup-device'

describe('All trips backup', () => {
  it('moves every field in all data tables and every attachment to an empty device', async () => {
    const source = await sampleDevice()
    const before = await source.snapshot()
    expect(Object.keys(before.records)).toHaveLength(14)
    for (const [table, rows] of Object.entries(before.records)) {
      expect(rows.length, table).toBeGreaterThan(0)
      for (const column of Object.keys(rows[0])) {
        expect(
          rows.some((row) => row[column] != null),
          table + '.' + column,
        ).toBe(true)
      }
    }
    const archive = await source.backup.create()
    const zip = unzipSync(archive)
    expect(JSON.parse(strFromU8(zip['manifest.json'])).version).toBe(1)
    expect(strFromU8(zip['portugal-sample.trkip/trip.trkip'])).toContain(
      'Portugal Sample',
    )
    expect(strFromU8(zip['portugal-sample.trkip/day-1.trkip'])).toContain(
      'Lisbon',
    )
    expect(zip['second.trkip/trip.trkip']).toBeDefined()
    expect(
      zip['portugal-sample.trkip/attachments/sample-flight-out/ticket.pdf'],
    ).toEqual(new Uint8Array([0, 128, 255]))
    const target = await device()
    const confirm = vi.fn()
    expect(await target.backup.restore(archive, confirm)).toBe(2)
    expect(confirm).not.toHaveBeenCalled()
    expect(await target.snapshot()).toEqual(before)
  })

  it('asks about each overlap and keeps newer local records and files on Cancel', async () => {
    const target = await sampleDevice()
    const backup = await target.backup.create()
    target.sql.exec(
      "UPDATE trips SET updated_at='2099-01-01' WHERE id='portugal-sample'; UPDATE items SET name='Changed'; UPDATE bookings SET notes='Updated'; DELETE FROM trips WHERE id='second'",
    )
    target.files.set('sample-flight-out/ticket.pdf', new Blob(['new']))
    const before = await target.snapshot()
    const confirm = vi.fn(() => false)
    expect(await target.backup.restore(backup, confirm)).toBe(1)
    expect(confirm).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('Portugal Sample'),
    )
    expect(target.records().trips).toHaveLength(2)
    expect(target.records().bookings).toEqual(before.records.bookings)
    expect((await target.snapshot()).files).toEqual(before.files)
  })

  it('replaces a trip only with permission and keeps newer rates even without cascades', async () => {
    const target = await sampleDevice()
    const backup = await target.backup.create()
    target.sql.exec(
      "PRAGMA foreign_keys=OFF; UPDATE bookings SET notes='Updated'; UPDATE exchange_rate_cache SET rate=2, fetched_at='2099-01-01'",
    )
    target.files.set('sample-flight-out/ticket.pdf', new Blob(['new']))
    expect(await target.backup.restore(backup, () => true)).toBe(2)
    const rows = target.records()
    expect(rows.bookings[0].notes).toBe('Sample note')
    expect(rows.exchange_rate_cache[0].rate).toBe(2)
    const path = String(rows.booking_attachments[0].file_path)
    expect((await target.snapshot()).files[path]).toEqual(
      new Uint8Array([0, 128, 255]),
    )
  })

  it('rolls back replacements and staged files if a later insert fails', async () => {
    const target = await sampleDevice()
    const backup = await target.backup.create()
    target.sql.exec(
      `UPDATE bookings SET notes='Keep'; CREATE TRIGGER fail BEFORE INSERT ON trips WHEN NEW.id='second' BEGIN SELECT RAISE(ABORT,'No space'); END;`,
    )
    target.files.clear()
    const before = await target.snapshot()
    await expect(target.backup.restore(backup, () => true)).rejects.toThrow(
      'No space',
    )
    expect(await target.snapshot()).toEqual(before)
  })

  it('rejects incomplete files, damaged data and unknown versions before it prompts', async () => {
    const target = await sampleDevice()
    const backup = await target.backup.create()
    const before = await target.snapshot()
    const confirm = vi.fn(() => true)
    for (const name of [
      'manifest.json',
      'portugal-sample.trkip/records.json',
      'portugal-sample.trkip/attachments/sample-flight-out/ticket.pdf',
    ]) {
      const files = unzipSync(backup)
      files[name] = strToU8('{"version":2}')
      await expect(
        target.backup.restore(zipSync(files, { level: 0 }), confirm),
      ).rejects.toThrow()
    }
    expect(confirm).not.toHaveBeenCalled()
    expect(await target.snapshot()).toEqual(before)
    target.files.clear()
    await expect(target.backup.create()).rejects.toThrow('Missing file')
  })
})
