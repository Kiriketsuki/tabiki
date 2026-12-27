import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import TripShareRow from '@/domains/sharing/components/TripShareRow.vue'
import { readShareConfig } from '@/domains/sharing/share-config'
import { createSharing, SHARING_KEY } from '@/domains/sharing/sharing'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import type { PlannerSession } from '@/domains/sharing/services/share-store'
import { sampleDevice } from '@test/helpers/backup-device'
import { FakeShareStore, ShareServer } from '@test/helpers/share-server'

const TRIP = 'portugal-sample'

async function openRow() {
  const { db, sql } = await sampleDevice()
  const trips = new TripRepository(db)
  const store = new FakeShareStore(new ShareServer())
  let session: PlannerSession | null = await store.signIn('a@example.com', '')
  const sharing = createSharing(db, store, {
    load: () => session,
    save: (next) => {
      session = next
    },
  })
  const page = { template: '<i />' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: page },
      { path: '/trips/:slug/share', name: 'share', component: page },
    ],
  })
  const readTrip = async () => (await trips.findWithEverything(TRIP))!
  const row = mount(TripShareRow, {
    props: { db, trip: await readTrip() },
    global: {
      plugins: [router],
      provide: { [SHARING_KEY as symbol]: sharing },
    },
  })
  const shows = (text: string) =>
    vi.waitFor(async () => {
      await flushPromises()
      expect(row.text()).toContain(text)
    })
  const edit = async () => {
    sql.exec(`UPDATE trips SET name = name || '!' WHERE id = '${TRIP}'`)
    await row.setProps({ trip: await readTrip() })
  }
  return { row, store, publisher: sharing.publisher, shows, edit, readTrip }
}

describe('TripShareRow', () => {
  it('leads to the share screen and says what the group sees', async () => {
    const { row, publisher, shows, edit, readTrip } = await openRow()
    await shows('Only you can see it')
    expect(row.attributes('href')).toBe('/trips/portugal-sample/share')

    await publisher.publish(TRIP)
    await row.setProps({ trip: await readTrip() })
    await shows('Published')
    await edit()
    await shows('Not published yet')
  })

  it('shows a publish and a stop that the server did not confirm', async () => {
    const { store, publisher, shows, edit } = await openRow()
    await publisher.publish(TRIP)
    store.online = false
    await edit()
    await publisher.publish(TRIP)
    await edit()
    await shows('Not confirmed yet')
    await publisher.stop(TRIP)
    await edit()
    await shows('Not stopped yet')
    // The app sends the stop by itself, and the row follows.
    store.online = true
    await publisher.resumeAll()
    await shows('Link stopped')
  })
})

describe('readShareConfig', () => {
  beforeEach(() => vi.unstubAllEnvs())
  afterEach(() => vi.unstubAllEnvs())

  it('needs both settings, so that the live app shows nothing half finished', () => {
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'demo')
    vi.stubEnv('VITE_FIREBASE_API_KEY', ' ')
    expect(readShareConfig()).toBeNull()
    vi.stubEnv('VITE_FIREBASE_API_KEY', 'key')
    expect(readShareConfig()).toEqual({ projectId: 'demo', apiKey: 'key' })
  })
})
