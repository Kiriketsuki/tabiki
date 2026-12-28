// @vitest-environment node
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it, vi } from 'vitest'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { isComplete } from '@/domains/trip-data/services/moved-amounts'
import { device, sampleDevice } from '@test/helpers/backup-device'

const never = () => Promise.reject(new Error('The app is empty.'))

describe('The way from the browser into the phone app', () => {
  it('finds equal numbers on both sides', async () => {
    const browser = await sampleDevice()
    const phone = await device()
    const moved = await phone.backup.moveIn(
      await browser.backup.create(),
      never,
    )
    expect(moved.inApp).toEqual(moved.inBackup)
    const count = async (table: string) =>
      (await browser.db.execute(`SELECT id FROM ${table}`)).length
    expect(moved.inBackup).toEqual({
      trips: 2,
      stops: await count('items'),
      bookings: await count('bookings'),
      files: 1,
    })
    expect(isComplete(moved)).toBe(true)
    // The browser keeps its trips.
    const rows = await browser.db.execute('SELECT id FROM trips')
    expect(rows).toHaveLength(2)
  })

  it('names each ticket that the browser could not read', async () => {
    const browser = await sampleDevice()
    const phone = await device()
    browser.files.delete('sample-flight-out/ticket.pdf')
    const moved = await phone.backup.moveIn(
      await browser.backup.create(),
      never,
    )
    expect(moved.inApp).toEqual(moved.inBackup)
    expect(moved.leftOut).toEqual({ trips: [], files: ['ticket.pdf'] })
    expect(isComplete(moved)).toBe(false)
  })

  it('names a trip that the browser could not read', async () => {
    const browser = await sampleDevice()
    const phone = await device()
    const read = TripRepository.prototype.findWithEverything
    const damaged = vi
      .spyOn(TripRepository.prototype, 'findWithEverything')
      .mockImplementation(function (this: TripRepository, id) {
        if (id === 'second') return Promise.reject(new Error('damaged'))
        return read.call(this, id)
      })
    const archive = await browser.backup.create()
    damaged.mockRestore()
    const moved = await phone.backup.moveIn(archive, never)
    expect(moved.leftOut).toEqual({ trips: ['Portugal Sample'], files: [] })
    expect(isComplete(moved)).toBe(false)
  })

  it('names a trip that does not fit into the backup', async () => {
    const browser = await sampleDevice()
    const phone = await device()
    browser.sql.exec("UPDATE trips SET name = 'Weekend' WHERE id = 'second'")
    browser.sql.exec(
      "UPDATE booking_attachments SET file_path = 'tickets/ticket.pdf'",
    )
    const moved = await phone.backup.moveIn(
      await browser.backup.create(),
      never,
    )
    expect(moved.inApp.trips).toBe(1)
    expect(moved.leftOut.trips).toEqual(['Portugal Sample'])
    expect(isComplete(moved)).toBe(false)
  })

  it('does not count a missing small picture', async () => {
    const browser = await sampleDevice()
    const phone = await device()
    browser.files.delete('sample-flight-out/thumb.png')
    const archive = await browser.backup.create()
    expect(isComplete(await phone.backup.moveIn(archive, never))).toBe(true)
  })

  it('changes nothing for a backup that cannot name what is missing', async () => {
    const browser = await sampleDevice()
    const phone = await device()
    const files = unzipSync(await browser.backup.create())
    const manifest = JSON.parse(strFromU8(files['manifest.json']))
    delete manifest.left_out
    files['manifest.json'] = strToU8(JSON.stringify(manifest))
    const old = zipSync(files)
    phone.files.set('second/ticket.pdf', new Blob(['keep']))
    const before = await phone.snapshot({ allTables: true })
    await expect(phone.backup.moveIn(old, never)).rejects.toThrow(
      'This backup is from an older version of Tabiki. Nothing changed on this device.',
    )
    expect(await phone.snapshot({ allTables: true })).toEqual(before)
    // A normal restore still takes it.
    expect(await phone.backup.restore(old, never)).toBe(2)
  })

  it('says that a file differs when the person keeps another one', async () => {
    const browser = await sampleDevice()
    const phone = await device()
    const archive = await browser.backup.create()
    await phone.backup.moveIn(archive, never)
    const [path] = phone.files.keys()
    phone.files.set(path, new Blob(['another ticket']))
    const moved = await phone.backup.moveIn(archive, () => false)
    expect(moved.inBackup.files).toBe(1)
    expect(moved.inApp.files).toBe(0)
    expect(isComplete(moved)).toBe(false)
  })
})
