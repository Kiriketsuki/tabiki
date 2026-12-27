import { Blob as NodeBlob } from 'node:buffer'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { compareWithBackup } from '@/app/address-move'
import { followedTripId } from '@/domains/sharing/models/followed-trip'
import {
  lastContents,
  saveBackup,
} from '@/domains/trip-data/adapters/backup-file'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { sampleDevice } from '@test/helpers/backup-device'
import { stubLocalStorage } from '@test/helpers/fake-local-storage'

type Device = Awaited<ReturnType<typeof sampleDevice>>

beforeEach(() => {
  vi.restoreAllMocks()
  stubLocalStorage()
  URL.createObjectURL = () => 'blob:backup'
  URL.revokeObjectURL = () => undefined
  // The files of jsdom cannot give their bytes, and jsdom has no downloads.
  vi.stubGlobal('Blob', NodeBlob)
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockReturnValue()
})

const later = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function namedDevice(): Promise<Device> {
  const phone = await sampleDevice()
  phone.sql.exec(`
    UPDATE trips SET name='Portugal' WHERE id='portugal-sample';
    UPDATE trips SET name='Lisbon' WHERE id='second';
  `)
  return phone
}

const backUp = async ({ backup }: Device) => saveBackup(await backup.create())

const compare = ({ db }: Device) => compareWithBackup(db, lastContents() ?? [])

const publish = ({ sql }: Device) =>
  sql.exec(
    `INSERT INTO shares (id, link_secret, ticket, version, sent, switches, checked_lines)
     VALUES ('second', 'secret', 1, 1, '[]', '{}', '[]')`,
  )

it('names no trip while nothing changed after the backup', async () => {
  const phone = await namedDevice()
  publish(phone)
  await backUp(phone)
  expect(await compare(phone)).toEqual({ count: 2, changed: [], deleted: [] })
})

it('names every trip without a backup', async () => {
  const phone = await namedDevice()
  expect((await compare(phone)).changed).toHaveLength(2)
})

describe('names a trip', () => {
  it.each([
    ['a stop', "UPDATE items SET name='Late lunch' WHERE id='lunch-market'"],
    ['a booking', "UPDATE bookings SET notes='Seat 4'"],
    ['a file', 'DELETE FROM booking_attachments'],
  ])('after a change of %s', async (_what, change) => {
    const phone = await namedDevice()
    await backUp(phone)
    await later(5)
    phone.sql.exec(change)
    expect((await compare(phone)).changed).toEqual(['Portugal'])
  })

  it('that changed before the person saved the file', async () => {
    const phone = await namedDevice()
    const archive = await phone.backup.create()
    await later(5)
    phone.sql.exec("UPDATE items SET name='Late' WHERE id='lunch-market'")
    await saveBackup(archive)
    expect((await compare(phone)).changed).toEqual(['Portugal'])
  })

  it('whose ticket is not in the backup', async () => {
    const phone = await namedDevice()
    phone.files.clear()
    await backUp(phone)
    expect((await compare(phone)).changed).toEqual(['Portugal'])
  })

  it('that the backup left out', async () => {
    const phone = await namedDevice()
    const read = TripRepository.prototype.findWithEverything
    vi.spyOn(TripRepository.prototype, 'findWithEverything').mockImplementation(
      function (this: TripRepository, id) {
        if (id === 'second') return Promise.reject(new Error('damaged'))
        return read.call(this, id)
      },
    )
    await backUp(phone)
    expect((await compare(phone)).changed).toEqual(['Lisbon'])
  })

  it('that an older backup brought back', async () => {
    const phone = await namedDevice()
    const older = await phone.backup.create()
    await later(5)
    phone.sql.exec("UPDATE items SET name='Late' WHERE id='lunch-market'")
    await backUp(phone)
    await phone.backup.restore(older, () => true)
    expect((await compare(phone)).changed).toEqual(['Portugal'])
  })

  it('that came after the backup', async () => {
    const phone = await namedDevice()
    const both = await phone.backup.create()
    phone.sql.exec("DELETE FROM trips WHERE id='second'")
    await backUp(phone)
    await phone.backup.restore(both, () => false)
    expect((await compare(phone)).changed).toEqual(['Lisbon'])
  })

  it.each([
    ['publishes it for the first time', false, ''],
    ['publishes it again', true, 'UPDATE shares SET ticket=2, version=2'],
    [
      'stops its link',
      true,
      "UPDATE shares SET ticket=2, stop_state='waiting'",
    ],
  ])('when the planner %s', async (_what, isPublished, act) => {
    const phone = await namedDevice()
    if (isPublished) publish(phone)
    await backUp(phone)
    if (!isPublished) publish(phone)
    phone.sql.exec(act)
    expect((await compare(phone)).changed).toEqual(['Lisbon'])
  })
})

it('names a trip that the person deleted after the backup', async () => {
  const phone = await namedDevice()
  await backUp(phone)
  phone.sql.exec("DELETE FROM trips WHERE id='second'")
  expect(await compare(phone)).toEqual({
    count: 1,
    changed: [],
    deleted: ['Lisbon'],
  })
})

it('leaves out a trip of another planner', async () => {
  const phone = await namedDevice()
  phone.sql.exec(
    `UPDATE trips SET id='${followedTripId('a'.repeat(32))}' WHERE id='second'`,
  )
  await backUp(phone)
  expect(await compare(phone)).toEqual({ count: 1, changed: [], deleted: [] })
})
