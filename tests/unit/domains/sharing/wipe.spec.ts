import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SettingsView from '@/app/views/SettingsView.vue'
import type { PlannerSession } from '@/domains/sharing/services/share-store'
import { createSharing, SHARING_KEY } from '@/domains/sharing/sharing'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { FilesLeftError } from '@/shared/db/delete-databases'
import { sampleDevice } from '@test/helpers/backup-device'
import { FakeShareStore, ShareServer } from '@test/helpers/share-server'

const SESSION: PlannerSession = {
  plannerId: 'planner',
  email: 'planner@example.com',
  refreshToken: 'refresh',
  signInId: 'first',
}

/** IndexedDB answers a moment after the request. */
function deleted(): Partial<IDBOpenDBRequest> {
  const request: Partial<IDBOpenDBRequest> = {}
  setTimeout(() => request.onsuccess?.call(request as never, {} as Event))
  return request
}

async function openSettings() {
  const { db, sql } = await sampleDevice()
  const server = new ShareServer()
  const store = new FakeShareStore(server)
  const sharing = createSharing(db, store, { load: () => SESSION, save() {} })
  await sharing.publisher.publish('portugal-sample')
  const wrapper = mount(SettingsView, {
    global: { provide: { [DB_KEY]: db, [SHARING_KEY]: sharing } },
  })
  const wipe = () => wrapper.get('.settings__danger-btn').trigger('click')
  return { server, store, sql, wipe }
}

describe('a wipe of the database', () => {
  const deleteDatabase = vi.fn()
  const confirm = vi.fn<(question: string) => boolean>()

  beforeEach(() => {
    setActivePinia(createPinia())
    vi.stubGlobal('localStorage', { getItem: () => null, setItem() {} })
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener() {},
    }))
    vi.stubGlobal('confirm', confirm.mockReset().mockReturnValue(true))
    vi.stubGlobal('indexedDB', {
      databases: () => Promise.resolve([{ name: 'tabiki-vfs' }]),
      deleteDatabase: deleteDatabase.mockReset().mockImplementation(deleted),
    })
    // The page of the test cannot reload, and says so.
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('stops each link first', async () => {
    const { server, wipe } = await openSettings()
    deleteDatabase.mockImplementation(() => {
      expect(server.writes.at(-1)?.state).toBe('stopped')
      return deleted()
    })
    await wipe()
    await vi.waitFor(() => expect(deleteDatabase).toHaveBeenCalledTimes(1))
    expect(confirm).toHaveBeenCalledTimes(1)
  })

  it('names each trip whose link stays open, and waits for an answer', async () => {
    const { store, wipe } = await openSettings()
    store.online = false
    confirm.mockReturnValueOnce(true).mockReturnValueOnce(false)
    await wipe()
    await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(2))
    expect(confirm.mock.calls[1][0]).toContain('the link of: Portugal Sample.')
    await flushPromises()
    expect(deleteDatabase).not.toHaveBeenCalled()

    await wipe()
    await vi.waitFor(() => expect(deleteDatabase).toHaveBeenCalledTimes(1))
  })

  it('still works when the app cannot read the links', async () => {
    const { sql, wipe } = await openSettings()
    sql.exec('DROP TABLE shares')
    await wipe()
    await vi.waitFor(() => expect(deleteDatabase).toHaveBeenCalledTimes(1))
    expect(confirm.mock.calls[1][0]).toContain('could not read')
  })

  it('starts the app again when the phone keeps some files', async () => {
    const { wipe } = await openSettings()
    const alert = vi.fn()
    vi.stubGlobal('alert', alert)
    deleteDatabase.mockImplementation(() => {
      throw new FilesLeftError(new Error('The file is still there.'))
    })
    await wipe()
    await vi.waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        expect.stringContaining('some files are still on this phone'),
      ),
    )
    // The page of the test cannot reload, and jsdom reports each try.
    await vi.waitFor(() =>
      expect(JSON.stringify(vi.mocked(console.error).mock.calls)).toMatch(
        /navigation/i,
      ),
    )
  })
})
