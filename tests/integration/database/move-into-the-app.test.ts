// @vitest-environment node
import { describe, expect, it } from 'vitest'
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
