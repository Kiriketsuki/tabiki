// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { device, sampleDevice } from '@test/helpers/backup-device'

const TICKET = 'sample-flight-out/ticket.pdf'

/** The backup of a phone holds the trips of last night and no file. */
async function newPhone() {
  const old = await sampleDevice()
  const archive = await old.backup.create()
  const phone = await device()
  await phone.backup.restore(archive, () => false)
  phone.files.clear()
  phone.sql.exec("UPDATE trips SET name = 'A newer name' WHERE id = 'second'")
  return { old, archive, phone }
}

describe('A new phone with the trips and without the tickets', () => {
  it('takes only the tickets from an older backup file', async () => {
    const { old, archive, phone } = await newPhone()
    const before = phone.records()
    expect(await phone.backup.bringMissingFiles(archive)).toBe(1)
    const bytes = async (files: Map<string, Blob>, path: string) =>
      new Uint8Array((await files.get(path)?.arrayBuffer()) ?? [])
    for (const path of [TICKET, 'sample-flight-out/thumb.png'])
      expect(await bytes(phone.files, path)).toEqual(
        await bytes(old.files, path),
      )
    // Each newer change of a trip stays.
    expect(phone.records()).toEqual(before)
  })

  it('keeps a ticket that is there, and takes no other one', async () => {
    const { archive, phone } = await newPhone()
    const own = new Blob(['own'])
    phone.files.set(TICKET, own)
    expect(await phone.backup.bringMissingFiles(archive)).toBe(0)
    expect(phone.files.get(TICKET)).toBe(own)

    phone.files.clear()
    phone.sql.exec('UPDATE booking_attachments SET size_bytes = 4')
    expect(await phone.backup.bringMissingFiles(archive)).toBe(0)
    expect(phone.files.size).toBe(0)
  })

  it('puts no ticket at another booking with the same id of the file', async () => {
    const { archive, phone } = await newPhone()
    phone.sql.exec(
      `UPDATE booking_attachments SET booking_id =
         (SELECT id FROM bookings WHERE id <> 'sample-flight-out' LIMIT 1)`,
    )
    expect(await phone.backup.bringMissingFiles(archive)).toBe(0)
    expect(phone.files.size).toBe(0)
  })

  it('refuses a damaged file and changes nothing', async () => {
    const { archive, phone } = await newPhone()
    const damaged = archive.slice(0, archive.length / 2)
    await expect(phone.backup.bringMissingFiles(damaged)).rejects.toThrow()
    expect(phone.files.size).toBe(0)
  })
})
