import { beforeEach, expect, it, vi } from 'vitest'
import { moveSince, readOwnTrips } from '@/app/address-move'
import { followedTripId } from '@/domains/sharing/models/followed-trip'
import {
  lastBackup,
  saveBackup,
} from '@/domains/trip-data/adapters/backup-file'
import { sampleDevice } from '@test/helpers/backup-device'

beforeEach(() => {
  localStorage.clear()
  URL.createObjectURL = () => 'blob:backup'
  URL.revokeObjectURL = () => undefined
  // jsdom has no downloads.
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockReturnValue()
})

const later = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

it('keeps the time of the first notice', async () => {
  const first = moveSince()
  await later(5)
  expect(moveSince()).toBe(first)
})

it('names no trip while nothing changed after the backup', async () => {
  const { backup, db } = await sampleDevice()
  await later(5)
  await saveBackup(await backup.create())
  expect(await readOwnTrips(db, lastBackup())).toEqual({
    count: 2,
    changed: [],
  })
})

it.each([
  ['a stop', "UPDATE items SET name='Late lunch' WHERE id='lunch-market'"],
  ['a booking', "UPDATE bookings SET notes='Seat 4'"],
  ['a file', 'DELETE FROM booking_attachments'],
])('names the trip after a change of %s', async (_what, change) => {
  const { backup, db, sql } = await sampleDevice()
  await later(5)
  await saveBackup(await backup.create())
  sql.exec(change)
  const { changed } = await readOwnTrips(db, lastBackup())
  expect(changed).toEqual(['Portugal Sample'])
})

it('names a trip that changed before the person saved the file', async () => {
  const { backup, db, sql } = await sampleDevice()
  await later(5)
  const archive = await backup.create()
  sql.exec("UPDATE items SET name='Late lunch' WHERE id='lunch-market'")
  await later(5)
  await saveBackup(archive)
  const { changed } = await readOwnTrips(db, lastBackup())
  expect(changed).toEqual(['Portugal Sample'])
})

it('names a trip that the planner published after the backup', async () => {
  const { backup, db, sql } = await sampleDevice()
  await later(5)
  await saveBackup(await backup.create())
  const sent = JSON.stringify([
    { mark: 'm', version: 1, digest: 'd', at: new Date().toISOString() },
  ])
  sql.exec(
    `INSERT INTO shares (id, link_secret, ticket, version, sent, switches, checked_lines)
     VALUES ('second', 'secret', 1, 1, '${sent}', '{}', '[]')`,
  )
  const { changed } = await readOwnTrips(db, lastBackup())
  expect(changed).toHaveLength(1)
})

it('leaves out a trip of another planner', async () => {
  const { db, sql } = await sampleDevice()
  sql.exec(
    `UPDATE trips SET id='${followedTripId('a'.repeat(32))}' WHERE id='second'`,
  )
  expect((await readOwnTrips(db, null)).count).toBe(1)
})
