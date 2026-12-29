import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  deleteDatabases,
  FilesLeftError,
  PhoneFullError,
} from '@/shared/db/delete-databases'

import { openPhoneChoices } from '@/shared/phone-choices'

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

  const current = {
    revision: crypto.randomUUID(),
    generation: '0',
    signInId: crypto.randomUUID(),
  }
  const choices = vi.fn()
  const bridge = { choices, choose: vi.fn() }

  beforeEach(async () => {
    vi.resetAllMocks()
    choices.mockResolvedValue(current)
    await openPhoneChoices(bridge, '-')
    vi.stubGlobal('indexedDB', {
      databases: () => Promise.resolve([{ name: 'tabiki-preferences' }]),
      deleteDatabase,
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it.each([false, true])(
    'sends the checkbox with the original decision (%s)',
    async (signOut) => {
      await deleteDatabases(signOut ? current.signInId : undefined)
      expect(phone.deleteTrips).toHaveBeenCalledExactlyOnceWith({
        revision: current.revision,
        signOut,
      })
      expect(bridge.choose).not.toHaveBeenCalled()
    },
  )

  it('does not apply an older checkbox to another sign-in', async () => {
    await expect(deleteDatabases(crypto.randomUUID())).rejects.toThrow(
      'sign-in changed',
    )
    expect(phone.deleteTrips).not.toHaveBeenCalled()
    expect(phone.deleteFiles).not.toHaveBeenCalled()
  })

  it('can delete on the same page after the phone saved a sign-out but lost the reply', async () => {
    const revision = crypto.randomUUID()
    choices.mockResolvedValueOnce({ ...current, signInId: '-', revision })
    await deleteDatabases(current.signInId)
    expect(phone.deleteTrips).toHaveBeenCalledExactlyOnceWith({
      revision,
      signOut: true,
    })
  })

  it.each(['trip', 'planner'])(
    'refuses the old delete after a different %s',
    async (change) => {
      const next = { ...current, revision: crypto.randomUUID() }
      if (change === 'trip') next.generation = crypto.randomUUID()
      else next.signInId = crypto.randomUUID()
      choices.mockResolvedValueOnce(next)
      await expect(deleteDatabases()).rejects.toThrow()
      expect(phone.deleteTrips).not.toHaveBeenCalled()
      expect(phone.deleteFiles).not.toHaveBeenCalled()
    },
  )

  it('uses the sign-out choice after making room on a full first start', async () => {
    choices.mockResolvedValueOnce({ full: true })
    await openPhoneChoices(bridge, current.signInId)
    await deleteDatabases(current.signInId)
    expect(choices).toHaveBeenLastCalledWith({ adopt: current.signInId })
    expect(phone.deleteTrips).toHaveBeenCalledExactlyOnceWith({
      revision: current.revision,
      signOut: true,
    })
  })

  it('keeps the trips of a later planner while making room at the first start', async () => {
    choices.mockResolvedValueOnce({ full: true })
    await openPhoneChoices(bridge, '-')
    await expect(deleteDatabases()).rejects.toThrow('phone changed')
    expect(phone.deleteTrips).not.toHaveBeenCalled()
  })

  it('can make room for the upgrade before a confirmed delete', async () => {
    choices
      .mockResolvedValueOnce({ full: true })
      .mockResolvedValueOnce({ ...current, signInId: '-' })
    await openPhoneChoices(bridge, '-')
    await deleteDatabases()
    expect(phone.deleteTrips).toHaveBeenCalledExactlyOnceWith({
      revision: current.revision,
      signOut: false,
    })
    expect(phone.deleteFiles).toHaveBeenCalledTimes(2)
  })

  it.each([false, true])(
    'makes room once before a retry (still full %s)',
    async (full) => {
      const map =
        'tabiki-map-portugal%2Fsample:12345678-1234-4abc-91ab-123456789abc'
      const remove = vi.fn().mockResolvedValue(true)
      const removeItem = vi.fn()
      vi.stubGlobal('caches', {
        keys: vi
          .fn()
          .mockResolvedValue([
            map,
            'tabiki-map-portugal%2Fsample:unrelated',
            'other',
          ]),
        delete: remove,
      })
      vi.stubGlobal('localStorage', { removeItem })
      phone.deleteTrips
        .mockResolvedValueOnce({ full: true })
        .mockImplementationOnce(() => {
          expect(phone.deleteFiles).toHaveBeenCalledExactlyOnceWith({
            retiredOnly: true,
          })
          expect(phone.clearCamera).toHaveBeenCalledOnce()
          expect(deleteDatabase).not.toHaveBeenCalled()
          expect(remove).toHaveBeenCalledExactlyOnceWith(map)
          expect(removeItem).toHaveBeenCalledOnce()
          expect(removeItem).toHaveBeenCalledWith(
            'tabiki:saved-map:portugal/sample',
          )
          return Promise.resolve({ full })
        })
      phone.clearCamera.mockRejectedValueOnce(new Error('The camera is busy.'))
      if (full) {
        await expect(deleteDatabases()).rejects.toThrow(PhoneFullError)
        expect(deleteDatabase).not.toHaveBeenCalled()
        expect(phone.deleteFiles).toHaveBeenCalledOnce()
      } else {
        await deleteDatabases()
        expect(deleteDatabase).toHaveBeenCalledOnce()
        expect(phone.deleteFiles).toHaveBeenCalledTimes(2)
      }
      expect(phone.deleteTrips).toHaveBeenCalledTimes(2)
      expect(remove).toHaveBeenCalledOnce()
    },
  )

  it('retries on a full phone even when it cannot list the maps', async () => {
    vi.stubGlobal('caches', {
      keys: vi.fn().mockRejectedValue(new Error('Unavailable')),
    })
    phone.deleteTrips.mockResolvedValueOnce({ full: true })
    await deleteDatabases()
    expect(phone.deleteTrips).toHaveBeenCalledTimes(2)
    expect(deleteDatabase).toHaveBeenCalledOnce()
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

  it('only clears old files after the native call and still reports a failed move', async () => {
    phone.deleteTrips.mockResolvedValue({ filesLeft: true })
    await expect(deleteDatabases()).rejects.toThrow(FilesLeftError)
    expect(phone.deleteFiles).toHaveBeenCalledExactlyOnceWith({
      retiredOnly: true,
    })
    expect(phone.deleteTrips).toHaveBeenCalledBefore(phone.deleteFiles)
    expect(phone.clearCamera).toHaveBeenCalledOnce()
    expect(deleteDatabase).toHaveBeenCalledWith('tabiki-preferences')
  })

  it('clears tickets and the camera even when a browser store cannot open', async () => {
    vi.stubGlobal('indexedDB', {
      databases: () => Promise.reject(new Error('Not available')),
    })
    await expect(deleteDatabases()).rejects.toThrow(FilesLeftError)
    expect(phone.deleteFiles).toHaveBeenCalledExactlyOnceWith({
      retiredOnly: true,
    })
    expect(phone.clearCamera).toHaveBeenCalledOnce()
  })

  it('still clears the camera if the file call throws before it starts', async () => {
    phone.deleteFiles.mockImplementation(() => {
      throw new Error('Cannot start')
    })
    await expect(deleteDatabases()).rejects.toThrow(FilesLeftError)
    expect(phone.clearCamera).toHaveBeenCalledOnce()
    expect(deleteDatabase).toHaveBeenCalledWith('tabiki-preferences')
  })

  it('keeps the files when the trips stay', async () => {
    phone.deleteTrips.mockRejectedValue(new Error('The database is open.'))
    await expect(deleteDatabases()).rejects.toThrow('The database is open.')
    expect(phone.deleteFiles).not.toHaveBeenCalled()
    expect(phone.clearCamera).not.toHaveBeenCalled()
    expect(deleteDatabase).not.toHaveBeenCalled()
  })
})
