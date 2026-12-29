import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from 'vitest'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import DeleteAllTrips from '@/app/components/DeleteAllTrips.vue'
import RecoveryActions from '@/app/components/RecoveryActions.vue'
import SettingsView from '@/app/views/SettingsView.vue'
import { ShareRepository } from '@/domains/sharing/repositories/ShareRepository'
import { gateInMemory } from '@/domains/sharing/services/act-gate'
import { PublishService } from '@/domains/sharing/services/publish-service'
import { SHARING_KEY } from '@/domains/sharing/sharing'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import * as database from '@/shared/db/delete-databases'
import { sampleDevice } from '@test/helpers/backup-device'
import { SESSION } from '@test/helpers/planner-device'
import { pressWhenReady } from '@test/helpers/ready-button'
import { FakeShareStore, ShareServer } from '@test/helpers/share-server'

const TRIP = 'portugal-sample'

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(database, 'deleteDatabases').mockRejectedValue(
    new Error('Test only'),
  )
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
})

it('keeps backup off when the delete control goes away during the final erase', async () => {
  const erase = Promise.withResolvers<void>()
  vi.mocked(database.deleteDatabases).mockReturnValueOnce(erase.promise)
  const changed = vi.fn()
  const control = mount(DeleteAllTrips, {
    props: { disabled: false, 'onUpdate:wiping': changed },
  })
  const button = () =>
    control.findAll('button').find((b) => b.text() === 'Delete all trips')
  await pressWhenReady(button)
  await pressWhenReady(button)
  await vi.waitFor(() =>
    expect(database.deleteDatabases).toHaveBeenCalledTimes(1),
  )
  control.unmount()
  erase.reject(new Error('Test only'))
  await flushPromises()
  expect(changed.mock.calls).toEqual([[true]])
})

describe.each(['/settings', '/recovery'])(
  'Leaving %s during a delete',
  (path) => {
    it.each([
      'stop',
      'last link closed',
      'unknown links',
      'names',
      'question',
      'keep',
      'stay',
    ])('handles the answer about the links: %s', async (stage) => {
      const { db, sql } = await sampleDevice()
      const gate = gateInMemory()
      const shares = new ShareRepository(db)
      const server = new ShareServer()
      const store = new FakeShareStore(server)
      const sessions = { load: () => SESSION, save: vi.fn() }
      let finished = false
      const publisher = new PublishService({
        shares,
        store,
        sessions,
        gate,
        onWorkEnd: () => {
          finished = true
        },
      })
      await publisher.publish(TRIP)
      finished = false
      const wipe = vi.spyOn(publisher, 'deleteAll')
      const sharing = {
        publisher,
        sessions,
        windows: { listen: () => () => {} },
      }
      const router = createRouter({
        history: createMemoryHistory(),
        routes: [
          { path: '/settings', component: SettingsView },
          {
            path: '/recovery',
            component: RecoveryActions,
            props: { working: false },
          },
          { path: '/trips', component: { template: '<p>Trips</p>' } },
        ],
      })
      await router.push(path)
      const page = mount(RouterView, {
        global: {
          plugins: [createPinia(), router],
          provide: { [DB_KEY]: db, [SHARING_KEY]: sharing },
        },
      })
      const pause = Promise.withResolvers<void>()
      onTestFinished(() => {
        pause.resolve()
        page.unmount()
        sql.close()
      })
      const button = (label: string) =>
        page.findAll('button').find((b) => b.text() === label)
      const press = (label: string) => pressWhenReady(() => button(label))
      store.online = stage === 'last link closed' || stage === 'stay'
      const requests = store.requests
      let waiting = false
      if (stage === 'unknown links') {
        vi.spyOn(shares, 'findAll').mockImplementationOnce(async () => {
          waiting = true
          await pause.promise
          throw new Error('Cannot read links')
        })
      } else if (stage === 'names') {
        const execute = db.execute.bind(db)
        vi.spyOn(db, 'execute').mockImplementation(async (statement, args) => {
          if (statement === 'SELECT id, name FROM trips') {
            waiting = true
            await pause.promise
          }
          return execute(statement, args)
        })
      } else if (stage === 'stop' || stage === 'last link closed') {
        store.delay = pause.promise
      }
      await press('Delete all trips')
      await press('Delete all trips')
      if (stage === 'stay') {
        await vi.waitFor(() =>
          expect(database.deleteDatabases).toHaveBeenCalledTimes(1),
        )
        return
      }
      if (stage === 'question' || stage === 'keep') {
        await vi.waitFor(() =>
          expect(page.text()).toContain('Delete all trips now?'),
        )
      } else {
        await vi.waitFor(() =>
          expect(
            stage === 'names' || stage === 'unknown links'
              ? waiting
              : store.requests > requests,
          ).toBe(true),
        )
      }
      if (stage === 'keep') await press('Keep my trips')
      else await router.push('/trips')
      await flushPromises()
      // A slow link or name must not block another window after we leave.
      await expect(gate.enter(() => Promise.resolve(true))).resolves.toBe(true)
      pause.resolve()
      await flushPromises()
      if (stage === 'stop' || stage === 'last link closed') {
        await vi.waitFor(() => expect(finished).toBe(true))
      }
      await expect(wipe.mock.results[0].value).resolves.toBe(false)
      expect(database.deleteDatabases).not.toHaveBeenCalled()
      expect(sessions.save).not.toHaveBeenCalledWith(null)
      expect(
        await db.execute('SELECT id FROM trips WHERE id = ?', [TRIP]),
      ).toEqual([{ id: TRIP }])
      // The first link may have stopped already. Share the other trip for real.
      store.online = true
      const before = server.writes.length
      expect(await publisher.publish('second')).toMatchObject({
        kind: 'published',
      })
      expect(server.writes).toHaveLength(before + 1)
      expect(server.writes.at(-1)?.state).toBe('live')
      if (stage !== 'keep') await router.push(path)
      await flushPromises()
      for (const label of [
        'Back up everything',
        'Delete all trips',
        ...(path === '/settings' ? ['Restore'] : []),
      ]) {
        expect(button(label)?.element).toBeInstanceOf(HTMLButtonElement)
        expect(button(label)?.attributes('disabled')).toBeUndefined()
      }
    })
  },
)
