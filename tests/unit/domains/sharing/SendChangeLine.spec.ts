import type { FullTrip } from '@/domains/trip/models/persisted'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import SendChangeLine from '@/domains/sharing/components/SendChangeLine.vue'
import { createSharing, SHARING_KEY } from '@/domains/sharing/sharing'
import type { PlannerSession } from '@/domains/sharing/services/share-store'
import { useTestDayStore } from '@/domains/today/stores/test-day-store'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { sampleDevice } from '@test/helpers/backup-device'
import { FakeShareStore, ShareServer } from '@test/helpers/share-server'

const TRIP = 'portugal-sample'
const OLD = 'Your group still sees the old plan.'
const NEW = 'Your group has the new plan.'
const LATER = 'Tabiki sends the change when it is open and has a signal.'

async function openLine(prepare?: 'no link' | 'stopped') {
  const { db, sql } = await sampleDevice()
  const server = new ShareServer()
  const store = new FakeShareStore(server)
  let session: PlannerSession | null = await store.signIn('a@example.com', '')
  const sharing = createSharing(db, store, {
    load: () => session,
    save: (next) => {
      session = next
    },
  })
  const { publisher } = sharing
  if (prepare !== 'no link') await publisher.publish(TRIP)
  if (prepare === 'stopped') await publisher.stop(TRIP)

  const page = { template: '<i />' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: page },
      { path: '/trips/:slug/share', name: 'share', component: page },
    ],
  })
  const trips = new TripRepository(db)
  const readTrip = async () => (await trips.findWithEverything(TRIP))!
  const line = mount(SendChangeLine, {
    props: { trip: await readTrip() },
    global: {
      plugins: [router],
      provide: {
        [DB_KEY as symbol]: db,
        [SHARING_KEY as symbol]: sharing,
      },
    },
  })
  const settle = async () => {
    for (let turn = 0; turn < 5; turn += 1) {
      await flushPromises()
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
  }
  const change = async (text = '!') => {
    sql.exec(`UPDATE trips SET name = name || '${text}' WHERE id = '${TRIP}'`)
    await line.setProps({ trip: await readTrip() })
    await settle()
  }
  const shows = (text: string) =>
    vi.waitFor(async () => {
      await flushPromises()
      expect(line.text()).toContain(text)
    })
  const send = async () => {
    await line.get('button').trigger('click')
    await settle()
  }
  await settle()
  return {
    ...{ line, server, store, publisher, router },
    ...{ change, shows, send, settle, signOut: () => (session = null) },
  }
}

describe('the line on Today for a planner who shares the trip', () => {
  beforeEach(() => setActivePinia(createPinia()))
  afterEach(() => vi.useRealTimers())

  it('appears after a change, sends it with one tap and goes away', async () => {
    const { line, server, change, shows, send } = await openLine()
    expect(line.text()).toBe('')
    await change()
    await shows(OLD)
    expect(server.writes).toHaveLength(1)
    await send()
    await shows(NEW)
    expect(server.writes).toHaveLength(2)
    expect(line.find('button').exists()).toBe(false)
    await vi.waitFor(() => expect(line.text()).toBe(''), { timeout: 8_000 })
  }, 15_000)

  it('tells the page when one tap can send, and gives the words for the bar', async () => {
    const { line, store, change, settle } = await openLine()
    const { send } = line.vm as unknown as {
      send(): Promise<string | undefined>
    }
    const last = () => line.emitted('update:canSend')?.at(-1)
    await change()
    expect(last()).toEqual([true])
    expect(await send()).toBe(NEW)
    await settle()
    expect(last()).toEqual([false])
    store.online = false
    await change('?')
    expect(await send()).toBe(`${OLD} ${LATER}`)
  })

  it('sends the change later when there is no signal', async () => {
    const { server, store, publisher, change, shows, send } = await openLine()
    store.online = false
    await change()
    await send()
    await shows(LATER)
    store.online = true
    await publisher.resumeAll()
    await shows(NEW)
    expect(server.writes).toHaveLength(2)
  })

  it('offers the tap again when the plan changes while a publish waits', async () => {
    const { line, store, change, shows, send } = await openLine()
    store.online = false
    await change()
    await send()
    await shows(LATER)
    await change('?')
    await shows(OLD)
    expect(line.find('button').exists()).toBe(true)
  })

  it.each([
    ['a new sign-in', 'sign-in'],
    ['a line that looks like a code', 'code'],
  ])('opens the share screen for %s, and sends nothing', async (_name, why) => {
    const { server, router, publisher, change, send, signOut } =
      await openLine()
    if (why === 'sign-in') signOut()
    else {
      const switches = { bookingCodes: false, costs: false, notes: true }
      await publisher.saveSwitches(TRIP, switches)
    }
    await change()
    await send()
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('share'))
    expect(server.writes).toHaveLength(1)
  })

  it('sends only what the switches allowed before', async () => {
    const { publisher, change, send } = await openLine()
    await change()
    await send()
    const share = await publisher.find(TRIP)
    expect(share!.switches).toEqual({
      bookingCodes: false,
      costs: false,
      notes: false,
    })
  })

  describe('never appears', () => {
    it.each(['no link', 'stopped'] as const)('with %s', async (state) => {
      const { line, change } = await openLine(state)
      await change()
      expect(line.text()).toBe('')
    })

    it('during a test day', async () => {
      const { line, change } = await openLine()
      const zone = 'Europe/Lisbon'
      const moment = new Date('2027-05-10T09:00:00Z')
      useTestDayStore().show(TRIP, { moment, zone })
      await change()
      expect(line.text()).toBe('')
      useTestDayStore().end()
    })

    it('for a viewer', async () => {
      const { line, change } = await openLine()
      await change()
      const { trip } = line.props() as { trip: FullTrip }
      const id = `shared-${'a'.repeat(32)}`
      await line.setProps({ trip: { ...trip, trip: { ...trip.trip, id } } })
      await flushPromises()
      expect(line.text()).toBe('')
    })
  })

  it('waits while a finger is on the page', async () => {
    const { line, change, shows, settle } = await openLine()
    const touch = (type: string, count: number) =>
      window.dispatchEvent(
        Object.assign(new Event(type), { touches: { length: count } }),
      )
    touch('touchstart', 1)
    await change()
    await settle()
    expect(line.text()).toBe('')
    touch('touchend', 0)
    await shows(OLD)
  })
})
