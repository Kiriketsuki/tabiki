import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkLostFiles } from '@/app/lost-files'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import {
  forgetLostFiles,
  lookForLostFiles,
  lostFiles,
} from '@/shared/incoming-file'
import { sampleDevice } from '../../helpers/backup-device'

vi.mock('@/shared/phone-app', () => ({ isPhoneApp: () => true }))

const NOTE = 'tabiki:waiting-files'
/** The sample trip has a file "ticket.pdf" with 3 bytes from 1 January 2027. */
const TICKET = {
  name: 'ticket.pdf',
  size: 3,
  arrivedAt: '2026-12-31T23:59:00.000Z',
}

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

  it('leaves out a ticket that has its booking, also from the note', async () => {
    const { db } = await sampleDevice()
    const lost = { ...TICKET, name: 'hotel.pdf' }
    startWith(TICKET, lost)
    await checkLostFiles(db)
    expect(lostFiles.value).toEqual([lost])
    expect(localStorage.getItem(NOTE)).toBe(JSON.stringify([lost]))
  })

  it('names a ticket when only an older or another file has its name', async () => {
    const { db } = await sampleDevice()
    const later = { ...TICKET, arrivedAt: '2027-06-01T00:00:00.000Z' }
    const other = { ...TICKET, size: 4 }
    startWith(later, other)
    await checkLostFiles(db)
    expect(lostFiles.value).toEqual([later, other])
  })

  it('names each file when the database gives no answer', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    startWith(TICKET)
    await checkLostFiles({
      execute: () => Promise.reject(new Error('closed')),
    } as unknown as ISqliteAdapter)
    expect(lostFiles.value).toEqual([TICKET])
  })

  it('starts without a note that nobody can read', () => {
    startWith('ticket.pdf' as unknown as object, { name: 'ticket.pdf' })
    expect(lostFiles.value).toEqual([])
    localStorage.setItem(NOTE, 'no JSON')
    lookForLostFiles()
    expect(lostFiles.value).toEqual([])
  })
})
