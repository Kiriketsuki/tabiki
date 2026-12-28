import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkLostFiles } from '@/app/lost-files'
import { BookingService } from '@/domains/booking/services/BookingService'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import {
  addWaitingFile,
  forgetLostFiles,
  idOfFile,
  lookForLostFiles,
  lostFiles,
  removeWaitingFile,
  waitingFiles,
} from '@/shared/incoming-file'
import { sampleDevice } from '../../helpers/backup-device'

vi.mock('@/shared/phone-app', () => ({ isPhoneApp: () => true }))

const NOTE = 'tabiki:waiting-files'
/** The sample trip has a file "ticket.pdf" with the ID "file". */
const SAVED = { id: 'file', name: 'ticket.pdf' }
const LOST = { id: 'attachment-lost', name: 'ticket.pdf' }

function startWith(...note: readonly object[]) {
  localStorage.setItem(NOTE, JSON.stringify(note))
  lookForLostFiles()
}

describe('The files that waited when the app closed', () => {
  afterEach(() => {
    forgetLostFiles()
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it.each([
    ['both files, because the app closed just after the save', [SAVED, LOST]],
    ['only the file that waits', [LOST]],
  ])(
    'name only the lost one of two tickets with one name when the note has %s',
    async (_when, note) => {
      const { db } = await sampleDevice()
      startWith(...note)
      await checkLostFiles(db)
      expect(lostFiles.value).toEqual([LOST])
      expect(localStorage.getItem(NOTE)).toBe(JSON.stringify([LOST]))
    },
  )

  it('find a ticket by the ID from its arrival', async () => {
    const { db } = await sampleDevice()
    const [first, second] = ['one', 'two'].map(
      (words) => new File([words], 'ticket.pdf'),
    )
    addWaitingFile(first)
    addWaitingFile(second)
    const note = localStorage.getItem(NOTE) ?? ''
    const store = {
      saveAttachment: () =>
        Promise.resolve({
          id: 'attachment-of-the-store',
          kind: 'document',
          filename: first.name,
          mime_type: 'application/pdf',
          file_path: 'sample-flight-out/first.pdf',
          size_bytes: first.size,
          created_at: '2027-01-01',
        }),
    }
    await new BookingService(db, store as never).addAttachment({
      id: idOfFile(first),
      bookingId: 'sample-flight-out',
      kind: 'document',
      file: first,
    })
    waitingFiles.value.forEach(removeWaitingFile)
    localStorage.setItem(NOTE, note)
    lookForLostFiles()
    await checkLostFiles(db)
    expect(lostFiles.value).toEqual([
      { id: idOfFile(second), name: 'ticket.pdf' },
    ])
  })

  it('names each file when the database gives no answer', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    startWith(LOST)
    await checkLostFiles({
      execute: () => Promise.reject(new Error('closed')),
    } as unknown as ISqliteAdapter)
    expect(lostFiles.value).toEqual([LOST])
  })

  it('starts without a note that nobody can read', () => {
    startWith('ticket.pdf' as unknown as object, { name: 'ticket.pdf' })
    expect(lostFiles.value).toEqual([])
    localStorage.setItem(NOTE, 'no JSON')
    lookForLostFiles()
    expect(lostFiles.value).toEqual([])
  })
})
