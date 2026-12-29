// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fakeTripDatabase } from '@test/helpers/phone-database'
import {
  PhoneSqliteAdapter,
  type TripDatabase,
} from '@/shared/db/PhoneSqliteAdapter'
import { phoneBackupState } from '@/shared/phone-backup'
import { tripFiles } from '@/domains/booking/services/phone-files'
import { checkPhoneTickets } from '@/domains/booking/services/phone-ticket-cleanup'
import { withAttachmentAccess } from '@/domains/booking/services/attachment-cleanup'

vi.mock('@/shared/phone-backup', () => ({ phoneBackupState: vi.fn() }))
vi.mock('@/domains/booking/services/phone-files', () => ({
  tripFiles: { list: vi.fn(), remove: vi.fn() },
}))

const files = new Map<string, number>()
let phone: TripDatabase
let db: PhoneSqliteAdapter
const check = 'f762c7bb-34fc-4c8c-a824-603ea9072815'
const checked = vi.fn(() => Promise.resolve())
const recovered = 'another/recovery'
const ticket = 'booking/ticket'
const picture = 'booking/picture'
const old = 'old/file'
const answer = () => Promise.resolve({ paths: [...files.keys()] })

async function open(options: NonNullable<PhoneSqliteAdapter['ticketCheck']>) {
  let count = 0
  db = new PhoneSqliteAdapter({
    ...phone,
    checked,
    async open() {
      await phone.open()
      // The first answer of an Android page can go to the old page.
      if (++count === 1) return new Promise<never>(() => {})
      return options
    },
  })
  await db.init()
  await db.execute('CREATE TABLE trips(id)')
  await db.execute(
    'CREATE TABLE booking_attachments(file_path, thumbnail_path)',
  )
  await db.execute('CREATE TABLE _removed_rows(table_name, row)')
}

async function replacement() {
  await db.execute("INSERT INTO trips VALUES('portugal-sample')")
  await db.execute('INSERT INTO booking_attachments VALUES(?, ?)', [
    '/' + ticket,
    picture,
  ])
  await db.execute(
    "INSERT INTO _removed_rows VALUES('booking_attachments', ?)",
    [JSON.stringify({ file_path: recovered })],
  )
  files.set(ticket, 2)
  files.set(picture, 3)
  files.set(recovered, 4)
}

beforeEach(() => {
  vi.resetAllMocks()
  phone = fakeTripDatabase(':memory:')
  vi.mocked(phoneBackupState).mockResolvedValue({
    wasRestored: false,
    copy: 'possible',
  })
  files.clear()
  files.set(old, 1)
  vi.mocked(tripFiles.list).mockImplementation(answer)
  vi.mocked(tripFiles.remove).mockImplementation(({ path }) =>
    Promise.resolve({ found: files.delete(path) }),
  )
})
afterEach(async () => {
  await phone.delete()
})

it('keeps the only copy on a phone that lost its database', async () => {
  await open({})
  await checkPhoneTickets(db)
  expect(files.get(old)).toBe(1)
  expect(tripFiles.list).not.toHaveBeenCalled()
  expect(checked).not.toHaveBeenCalled()
})

it('cleans a confirmed deletion on an empty replacement only once', async () => {
  await open({ check })
  await checkPhoneTickets(db)
  expect(files.size).toBe(0)
  expect(checked).toHaveBeenCalledExactlyOnceWith({ id: check })
  files.set(ticket, 2)
  await checkPhoneTickets(db)
  expect(files.get(ticket)).toBe(2)
  expect(checked).toHaveBeenCalledOnce()
})

it('waits for a restore and keeps its ticket, thumbnail and recovery file', async () => {
  await open({ check })
  let pending: Promise<void> | undefined
  await withAttachmentAccess(async () => {
    pending = checkPhoneTickets(db)
    await replacement()
    expect(tripFiles.list).not.toHaveBeenCalled()
  })
  await pending
  expect([...files]).toEqual([
    [ticket, 2],
    [picture, 3],
    [recovered, 4],
  ])
  expect(checked).toHaveBeenCalledExactlyOnceWith({ id: check })
})

it.each([
  'restore',
  'missing state',
  'damaged',
  'table',
  'short',
  'read',
  'bad row',
])('leaves all tickets alone on uncertainty (%s)', async (fault) => {
  await open({ check, skipCleanup: fault === 'damaged' })
  await replacement()
  if (fault === 'restore')
    vi.mocked(phoneBackupState).mockResolvedValue({
      wasRestored: true,
      copy: 'possible',
    })
  if (fault === 'missing state')
    vi.mocked(phoneBackupState).mockRejectedValue(new Error())
  if (fault === 'table') await db.execute('DROP TABLE _removed_rows')
  if (fault === 'bad row')
    await db.execute('INSERT INTO booking_attachments VALUES(NULL, NULL)')
  if (fault === 'read') vi.mocked(tripFiles.list).mockRejectedValue(new Error())
  if (fault === 'short') {
    const transaction = db.transaction.bind(db)
    db.transaction = (work) =>
      transaction((reader) =>
        work({
          async execute(sql, values) {
            const rows = await reader.execute(sql, values)
            return sql.includes('count(') ? rows : rows.slice(0, -1)
          },
        }),
      )
  }
  await checkPhoneTickets(db)
  expect(files.size).toBe(4)
  expect(tripFiles.remove).not.toHaveBeenCalled()
  expect(checked).not.toHaveBeenCalled()
})

it('leaves a check pending when a file stays or the acknowledgement fails', async () => {
  await open({ check })
  vi.mocked(tripFiles.remove).mockResolvedValueOnce({ found: false })
  await checkPhoneTickets(db)
  expect(checked).not.toHaveBeenCalled()
  checked.mockRejectedValueOnce(new Error())
  await checkPhoneTickets(db)
  expect(db.ticketCheck?.check).toBe(check)
  await replacement()
  await checkPhoneTickets(db)
  expect(db.ticketCheck).toBeUndefined()
  expect(files.get(ticket)).toBe(2)
})
