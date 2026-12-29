import { beforeEach, describe, expect, it, vi } from 'vitest'
import { deleteDatabases, FilesLeftError } from '@/shared/db/delete-databases'

const phone = vi.hoisted(() => ({
  deleteTrips: vi.fn(),
  deleteFiles: vi.fn(),
  clearCamera: vi.fn(),
}))

vi.mock('@/shared/phone-app', () => ({ isPhoneApp: () => true }))
vi.mock('@/shared/db/PhoneSqliteAdapter', () => ({
  tripDatabase: { delete: phone.deleteTrips },
}))
vi.mock('@/domains/booking/services/phone-files', () => ({
  tripFiles: { deleteAll: phone.deleteFiles, clearCamera: phone.clearCamera },
}))

describe('Delete all trips in the phone app', () => {
  const deleteDatabase = vi.fn()

  beforeEach(() => {
    vi.resetAllMocks()
    vi.stubGlobal('indexedDB', {
      databases: () => Promise.resolve([{ name: 'tabiki-preferences' }]),
      deleteDatabase,
    })
  })

  it('goes on when the phone keeps a file, and tells it', async () => {
    phone.deleteFiles.mockRejectedValue(new Error('The file is still there.'))
    await expect(deleteDatabases()).rejects.toThrow(FilesLeftError)
    expect(phone.clearCamera).toHaveBeenCalledOnce()
    expect(deleteDatabase).toHaveBeenCalledWith('tabiki-preferences')
  })

  it('reports a camera file that stays after the tickets go', async () => {
    const problem = new Error('The photo is still there.')
    phone.clearCamera.mockRejectedValue(problem)
    await expect(deleteDatabases()).rejects.toMatchObject({
      name: 'FilesLeftError',
      cause: problem,
    })
    expect(phone.deleteFiles).toHaveBeenCalledOnce()
    expect(deleteDatabase).toHaveBeenCalledWith('tabiki-preferences')
  })

  it('tries both and reports the ticket fault when neither folder opens', async () => {
    const ticket = new Error('The phone kept a ticket.')
    phone.deleteFiles.mockRejectedValue(ticket)
    phone.clearCamera.mockRejectedValue(new Error('The phone kept a photo.'))
    await expect(deleteDatabases()).rejects.toMatchObject({ cause: ticket })
    expect(phone.clearCamera).toHaveBeenCalledOnce()
  })

  it('keeps the files when the trips stay', async () => {
    phone.deleteTrips.mockRejectedValue(new Error('The database is open.'))
    await expect(deleteDatabases()).rejects.toThrow('The database is open.')
    expect(phone.deleteFiles).not.toHaveBeenCalled()
    expect(phone.clearCamera).not.toHaveBeenCalled()
    expect(deleteDatabase).not.toHaveBeenCalled()
  })
})
