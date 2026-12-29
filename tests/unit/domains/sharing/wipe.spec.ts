import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import {
  createMemoryHistory,
  createRouter,
  RouterView,
  type Router,
} from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SettingsView from '@/app/views/SettingsView.vue'
import type { PlannerSession } from '@/domains/sharing/services/share-store'
import { createSharing, SHARING_KEY } from '@/domains/sharing/sharing'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import * as backupFile from '@/domains/trip-data/adapters/backup-file'
import { FilesLeftError, PhoneFullError } from '@/shared/db/delete-databases'
import * as databases from '@/shared/db/delete-databases'
import * as phone from '@/shared/phone-app'
import { openPhoneChoices } from '@/shared/phone-choices'
import { sampleDevice } from '@test/helpers/backup-device'
import { FakeShareStore, ShareServer } from '@test/helpers/share-server'
import { pressWhenReady } from '@test/helpers/ready-button'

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

async function openSettings(router?: Router) {
  const { db, sql } = await sampleDevice()
  const server = new ShareServer()
  const store = new FakeShareStore(server)
  const save = vi.fn()
  const sharing = createSharing(db, store, { load: () => SESSION, save })
  await sharing.publisher.publish('portugal-sample')
  const provide = { [DB_KEY]: db, [SHARING_KEY]: sharing }
  const wrapper = router
    ? mount(RouterView, {
        global: { provide, plugins: [router], stubs: { PhoneCopyWords: true } },
      })
    : mount(SettingsView, { global: { provide } })
  const press = (label: string) =>
    pressWhenReady(() =>
      wrapper.findAll('button').find((each) => each.text() === label),
    )
  const question = () => wrapper.find('.safe-question').text()
  /** The first tap opens the question, and the second one answers it. */
  const wipe = async () => {
    await press('Delete all trips')
    await press('Delete all trips')
  }
  return {
    wrapper,
    server,
    store,
    sql,
    save,
    wipe,
    press,
    question,
    db,
    sharing,
  }
}

describe('a wipe of the database', () => {
  const deleteDatabase = vi.fn()

  beforeEach(() => {
    setActivePinia(createPinia())
    vi.stubGlobal('localStorage', { getItem: () => null, setItem() {} })
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener() {},
    }))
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
  })

  it('Issue 512: deletes the known stores when the browser cannot list them', async () => {
    vi.stubGlobal('indexedDB', { deleteDatabase })
    const { wipe } = await openSettings()
    await wipe()
    await vi.waitFor(() =>
      expect(deleteDatabase.mock.calls.flat().sort()).toEqual([
        'tabiki-attachments',
        'tabiki-vfs',
        'trkip-vfs',
      ]),
    )
  })

  it.each([false, true])(
    'Issue 519: signs out of sharing after the delete only on request: %s',
    async (signsOut) => {
      const { wrapper, server, save, press, question } = await openSettings()
      // The stop of a link renews the sign-in and saves it.
      save.mockImplementation((session: PlannerSession | null) => {
        if (session) return
        expect(server.writes.at(-1)?.state).toBe('stopped')
        expect(deleteDatabase).toHaveBeenCalled()
      })
      await press('Delete all trips')
      expect(question()).toContain(
        'Your settings and your sign-in for sharing stay.',
      )
      await wrapper.find('.safe-question input').setValue(signsOut)
      await press('Delete all trips')
      await vi.waitFor(() =>
        expect(JSON.stringify(vi.mocked(console.error).mock.calls)).toMatch(
          /navigation/i,
        ),
      )
      const signOuts = save.mock.calls.filter(([session]) => session === null)
      expect(signOuts).toHaveLength(signsOut ? 1 : 0)
    },
  )

  it('deletes nothing after the safe answer', async () => {
    const { server, press, question } = await openSettings()
    await press('Delete all trips')
    expect(question()).toContain('Delete all trips?')
    expect(question()).toContain('You cannot undo this.')
    await press('Keep my trips')
    await flushPromises()
    expect(deleteDatabase).not.toHaveBeenCalled()
    expect(server.writes.at(-1)?.state).not.toBe('stopped')
  })

  it('names each trip whose link stays open, and waits for an answer', async () => {
    const { store, wipe, press, question } = await openSettings()
    store.online = false
    await wipe()
    await vi.waitFor(() =>
      expect(question()).toContain('the link of: Portugal Sample.'),
    )
    await press('Keep my trips')
    await flushPromises()
    expect(deleteDatabase).not.toHaveBeenCalled()

    await wipe()
    await vi.waitFor(() => expect(question()).toContain('the link of:'))
    await press('Delete all trips')
    await vi.waitFor(() => expect(deleteDatabase).toHaveBeenCalledTimes(1))
  })

  it('still works when the app cannot read the links', async () => {
    const { sql, wipe, press, question } = await openSettings()
    sql.exec('DROP TABLE shares')
    await wipe()
    await vi.waitFor(() => expect(question()).toContain('could not read'))
    await press('Delete all trips')
    await vi.waitFor(() => expect(deleteDatabase).toHaveBeenCalledTimes(1))
  })

  it.each(['a tap', 'Forward', 'a read error'])(
    'keeps the second question in Settings during a slow stop with %s',
    async (way) => {
      vi.spyOn(phone, 'isPhoneApp').mockReturnValue(true)
      const router = createRouter({
        history: createMemoryHistory(),
        routes: [
          {
            path: '/settings',
            component: SettingsView,
            props: (to) => ({ licences: to.query.show === 'licences' }),
          },
        ],
      })
      const address = '/settings?show=licences'
      await router.push('/settings')
      await router.push(address)
      router.back()
      await flushPromises()
      const { wrapper, store, db, sharing, wipe, press, question } =
        await openSettings(router)
      const link = () => wrapper.find(`a[href="${address}"]`).exists()
      expect(link()).toBe(true)
      const stop = Promise.withResolvers<void>()
      const before = store.requests
      store.delay = stop.promise
      store.online = false
      await wipe()
      await vi.waitFor(() => expect(store.requests).toBeGreaterThan(before))
      expect(link()).toBe(false)
      const done = vi.fn()
      router.afterEach(done)
      if (way === 'Forward') router.forward()
      else await router.push(address)
      await vi.waitFor(() => expect(done).toHaveBeenCalled())
      expect(router.currentRoute.value.fullPath).toBe('/settings')
      if (way === 'a read error') {
        const execute = db.execute.bind(db)
        vi.spyOn(db, 'execute').mockImplementation((sql, params) =>
          sql === 'SELECT id, name FROM trips'
            ? Promise.reject(new Error('Could not read the trip names.'))
            : execute(sql, params),
        )
      }
      stop.resolve()
      if (way === 'a read error') {
        await vi.waitFor(() =>
          expect(wrapper.text()).toContain(
            'Tabiki could not delete the trips.',
          ),
        )
      } else {
        await vi.waitFor(() => expect(question()).toContain('Portugal Sample'))
        await press('Keep my trips')
      }
      await vi.waitFor(() => expect(link()).toBe(true))
      expect(deleteDatabase).not.toHaveBeenCalled()
      const buttons = wrapper.findAll('.settings__backup button')
      expect(buttons).toHaveLength(2)
      for (const button of buttons)
        expect(button.attributes('disabled')).toBeUndefined()
      await sharing.publisher.savePlannerName('portugal-sample', 'Sample')
      const saving = Promise.withResolvers<'shared'>()
      const save = vi
        .spyOn(backupFile, 'saveBackup')
        .mockReturnValue(saving.promise)
      await press('Back up everything')
      await vi.waitFor(() => expect(save).toHaveBeenCalledOnce())
      expect(link()).toBe(false)
      await router.push(address)
      expect(router.currentRoute.value.fullPath).toBe('/settings')
      saving.resolve('shared')
      await vi.waitFor(() => expect(link()).toBe(true))
      wrapper.unmount()
    },
  )

  it('Issue 512: says that the links ended when the delete fails after that', async () => {
    const { wrapper, wipe } = await openSettings()
    deleteDatabase.mockImplementation(() => {
      throw new Error('The browser refuses the delete.')
    })
    const problem = () => wrapper.find('.delete-all ~ [role=alert]').text()
    await wipe()
    await vi.waitFor(() =>
      expect(problem()).toBe(
        'Tabiki could not delete the trips. Your group can no longer open the links that you shared. Try again.',
      ),
    )
    // No link is open any more, so the second try has nothing to say about it.
    await wipe()
    await vi.waitFor(() =>
      expect(problem()).toBe('Tabiki could not delete the trips. Try again.'),
    )
  })

  it('says nothing about the links when one of them stays open', async () => {
    const { wrapper, store, wipe, press, question } = await openSettings()
    store.online = false
    deleteDatabase.mockImplementation(() => {
      throw new Error('The browser refuses the delete.')
    })
    await wipe()
    await vi.waitFor(() => expect(question()).toContain('the link of:'))
    await press('Delete all trips')
    await vi.waitFor(() =>
      expect(wrapper.find('.delete-all ~ [role=alert]').text()).toBe(
        'Tabiki could not delete the trips. Try again.',
      ),
    )
  })

  it.each([false, true])(
    'offers the choice on a full first start without using the sign-in (%s)',
    async (end) => {
      const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: '/settings', component: SettingsView }],
      })
      await router.push('/settings')
      const { wrapper, press, sharing, sql, store } = await openSettings(router)
      const id = crypto.randomUUID()
      vi.spyOn(phone, 'isPhoneApp').mockReturnValue(true)
      vi.spyOn(sharing.sessions, 'load').mockReturnValue(null)
      const remove = vi
        .spyOn(databases, 'deleteDatabases')
        .mockRejectedValue(new PhoneFullError())
      const choose = vi.fn()
      await openPhoneChoices(
        { choices: () => Promise.resolve({ full: true }), choose },
        id,
      )
      sql.exec('DELETE FROM shares')
      const before = store.requests
      await press('Delete all trips')
      const box = wrapper.find('.safe-question input')
      expect(box.exists()).toBe(true)
      await box.setValue(end)
      await press('Delete all trips')
      await vi.waitFor(() =>
        expect(remove).toHaveBeenCalledExactlyOnceWith(end ? id : undefined),
      )
      expect(choose).not.toHaveBeenCalled()
      expect(store.requests).toBe(before)
    },
  )

  it('names the full phone and keeps the sign-in when trips stay', async () => {
    const { wrapper, wipe, save } = await openSettings()
    save.mockClear()
    deleteDatabase.mockImplementation(() => {
      throw new PhoneFullError()
    })
    await wipe()
    await vi.waitFor(() => {
      const words = wrapper.find('.delete-all ~ [role=alert]').text()
      expect(words).toContain('Your group can no longer open the links')
      expect(words).toContain(
        'This phone is full. Free some space and try again.',
      )
    })
    expect(save).not.toHaveBeenCalledWith(null)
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
