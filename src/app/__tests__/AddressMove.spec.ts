import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import {
  backupTurns,
  keepContents,
  saveBackup,
} from '@/domains/trip-data/adapters/backup-file'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import AddressMove from '../components/AddressMove.vue'
import { stubLocalStorage } from '@test/helpers/fake-local-storage'

const push = vi.hoisted(() => vi.fn(() => Promise.resolve()))
const page = reactive({ name: 'trips' })
vi.mock('vue-router', () => ({
  useRoute: () => page,
  useRouter: () => ({ push }),
}))

const NEW = 'https://tabiki.app'
const trip = (name: string, updated_at = 'first') => ({
  id: name,
  name,
  updated_at,
})
/** The person saves a backup of the trips as they are now. */
const backUp = () =>
  saveBackup(
    keepContents(
      new Uint8Array(),
      trips.map(({ id, name, updated_at: date }) => ({
        id,
        name,
        date,
        link: null,
      })),
    ),
  )
let trips: ReturnType<typeof trip>[]

function setAddress(address: string): void {
  const tag = document.createElement('meta')
  tag.name = 'tabiki-new-address'
  tag.content = address
  document.head.append(tag)
}

async function show() {
  const db = {
    execute: (sql: string) =>
      Promise.resolve(sql.includes('FROM trips') ? trips : []),
  } as unknown as ISqliteAdapter
  const view = mount(AddressMove, { global: { provide: { [DB_KEY]: db } } })
  await flushPromises()
  return view
}

beforeEach(() => {
  stubLocalStorage()
  URL.createObjectURL = () => 'blob:backup'
  URL.revokeObjectURL = () => undefined
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockReturnValue()
  page.name = 'trips'
  trips = [trip('Portugal')]
})
afterEach(() => {
  document.head.replaceChildren()
  Reflect.deleteProperty(globalThis, 'TelegramWebviewProxy')
})

it('shows nothing without a new address', async () => {
  expect((await show()).text()).toBe('')
})

it('leads to the backup first, and links to the new address after it', async () => {
  setAddress(NEW)
  const view = await show()
  expect(view.text()).toContain('Tabiki has a new home: tabiki.app.')
  expect(view.find('a').exists()).toBe(false)
  await view.get('button').trigger('click')
  expect(push).toHaveBeenCalledWith({ name: 'settings' })

  page.name = 'settings'
  await backUp()
  await flushPromises()
  expect(view.get('a').attributes('href')).toBe(NEW)
  expect(view.find('button').exists()).toBe(false)
})

it('does not trust a backup of an older version, which has no list', async () => {
  setAddress(NEW)
  await saveBackup(new Uint8Array())
  expect((await show()).text()).toContain('make a backup here')
})

it('names the trip that changed, and not the other one', async () => {
  setAddress(NEW)
  trips = [trip('Portugal'), trip('Lisbon')]
  await backUp()
  trips = [trip('Portugal', 'later'), trip('Lisbon')]
  const view = await show()
  expect(view.get('[role="alert"]').text()).toContain('Portugal')
  expect(view.get('[role="alert"]').text()).not.toContain('Lisbon')

  // A restore in the settings can bring the same trip back.
  trips = [trip('Portugal'), trip('Lisbon')]
  backupTurns.value += 1
  await flushPromises()
  expect(view.find('[role="alert"]').exists()).toBe(false)
})

it('says that the backup still holds a deleted trip', async () => {
  setAddress(NEW)
  trips = [trip('Portugal'), trip('Lisbon')]
  await backUp()
  trips = [trip('Portugal')]
  expect((await show()).text()).toContain('still holds it: Lisbon.')
})

it('only links to the new address when there is nothing to move', async () => {
  setAddress(NEW)
  trips = []
  const view = await show()
  expect(view.text()).toContain('You have no trips of your own here.')
  expect(view.find('button').exists()).toBe(false)
  expect(view.get('a').attributes('href')).toBe(NEW)
})

it('stays away from the other pages', async () => {
  setAddress(NEW)
  page.name = 'today'
  expect((await show()).text()).toBe('')
})

it('offers no restore in a window of Telegram, which keeps its own trips', async () => {
  setAddress(window.location.origin)
  trips = []
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
    'Mozilla/5.0 (Linux; Android 16; K) Chrome/143.0.0.0 Mobile Safari/537.36',
  )
  expect((await show()).text()).toContain('Restore a backup')
  Object.assign(globalThis, { TelegramWebviewProxy: {} })
  expect((await show()).text()).toBe('')
})

it('offers the restore at the new address until a trip is there', async () => {
  setAddress(window.location.origin)
  expect((await show()).text()).toBe('')
  trips = []
  const view = await show()
  expect(view.text()).toContain('Did you use Tabiki at its old address?')
  await view.findAll('button')[1].trigger('click')
  expect(view.text()).toBe('')
  expect((await show()).text()).toBe('')
})
