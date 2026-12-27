import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { backedUpAt } from '@/domains/trip-data/adapters/backup-file'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import AddressMove from '../components/AddressMove.vue'

const push = vi.hoisted(() => vi.fn(() => Promise.resolve()))
const page = reactive({ name: 'trips' })
vi.mock('vue-router', () => ({
  useRoute: () => page,
  useRouter: () => ({ push }),
}))

const NEW = 'https://tabiki.app'
const trip = (name: string, at: number) => ({
  id: name,
  name,
  updated_at: new Date(at).toISOString(),
})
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
  localStorage.clear()
  backedUpAt.value = null
  page.name = 'trips'
  trips = [trip('Portugal', 1_000)]
})
afterEach(() => document.head.replaceChildren())

it('shows nothing without a new address', async () => {
  expect((await show()).text()).toBe('')
})

it('leads to the backup first, and links to the new address after it', async () => {
  setAddress(NEW)
  const view = await show()
  expect(view.text()).toContain('Tabiki moved to tabiki.app.')
  expect(view.find('a').exists()).toBe(false)
  await view.get('button').trigger('click')
  expect(push).toHaveBeenCalledWith({ name: 'settings' })

  page.name = 'settings'
  backedUpAt.value = Date.now() + 1
  await flushPromises()
  expect(view.get('a').attributes('href')).toBe(NEW)
  expect(view.find('button').exists()).toBe(false)
})

it('does not trust a backup from before the move', async () => {
  setAddress(NEW)
  backedUpAt.value = Date.now() - 60_000
  expect((await show()).text()).toContain('Make a backup here')
})

it('names the trip that changed after the backup', async () => {
  setAddress(NEW)
  const backup = Date.now() + 1_000
  backedUpAt.value = backup
  trips = [trip('Portugal', backup + 1), trip('Lisbon', backup - 1)]
  const alert = (await show()).get('[role="alert"]').text()
  expect(alert).toContain('Portugal')
  expect(alert).not.toContain('Lisbon')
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
