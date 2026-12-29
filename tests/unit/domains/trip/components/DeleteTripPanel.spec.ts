import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import DeleteTripPanel from '@/domains/trip/components/DeleteTripPanel.vue'
import type { FullTrip } from '@/domains/trip/models/persisted'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { BackupService } from '@/domains/trip-data/services/backup-service'
import { TestDayOpenError } from '@/domains/trip-data/services/test-day-open-error'
import { makeMockAdapter } from '@test/helpers/makeMockAdapter'

const trip = {
  trip: { id: 'sample', slug: 'sample', name: 'Sample trip' },
  destinations: [],
  days: [],
  items: [],
  tags: [],
} as unknown as FullTrip

describe('the backup before a trip goes away', () => {
  afterEach(() => vi.restoreAllMocks())

  async function backUp(reason: Error): Promise<string> {
    vi.spyOn(BackupService.prototype, 'createForTrip').mockRejectedValue(reason)
    const wrapper = mount(DeleteTripPanel, {
      props: { trip } as never,
      global: {
        plugins: [createPinia()],
        provide: { [DB_KEY as symbol]: makeMockAdapter() },
        stubs: { DialogTitle: { template: '<h2><slot /></h2>' } },
      },
    })
    const button = wrapper
      .findAll('button')
      .find((each) => each.text() === 'Back up first')
    await button?.trigger('click')
    await vi.waitFor(async () => {
      await flushPromises()
      expect(wrapper.find('[role="alert"]').exists()).toBe(true)
    })
    return wrapper.get('[role="alert"]').text()
  }

  it('says that a test day stops it', async () => {
    const text = 'A test day changed the plan of Sample trip.'
    expect(await backUp(new TestDayOpenError(text))).toContain(text)
  })

  it('gives no technical reason', async () => {
    const text = await backUp(new Error('SQLITE_IOERR'))
    expect(text).toContain('Tabiki could not back up the whole trip.')
    expect(text).not.toContain('SQLITE')
  })
})

describe('Issue 681: the question names the saved map that is there', () => {
  const list = 'tabiki:saved-map:sample'
  const cache = 'tabiki-map-sample:9bfd9d48-449e-49ea-85af-cdedfe482664'
  const map = {
    trip: 'sample',
    cache,
    persistent: false,
    stops: [],
    tiles: ['0/0/0'],
    lengths: [3],
    maxZoom: 14,
    overviewZoom: 0,
    styleVersion: 1,
    version: '20261220_080001_pt',
    storageBytes: 3,
    downloadBytes: 3,
    metadataBytes: null,
    savedAt: '2026-12-01T00:00:00.000Z',
  }
  let found: string[]

  function open() {
    vi.stubGlobal('caches', {
      keys: () => Promise.resolve(found),
      match: (_url: string, { cacheName = '' }: MultiCacheQueryOptions) =>
        Promise.resolve(
          found.includes(cacheName)
            ? new Response(JSON.stringify(map))
            : undefined,
        ),
      delete: () => Promise.resolve(true),
    })
    const wrapper = mount(DeleteTripPanel, {
      props: { trip } as never,
      global: {
        plugins: [createPinia()],
        provide: { [DB_KEY as symbol]: makeMockAdapter() },
        stubs: { DialogTitle: { template: '<h2><slot /></h2>' } },
      },
    })
    return wrapper
  }
  beforeEach(() => {
    found = []
    localStorage.clear()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('names a map that lost its list', async () => {
    found = [cache]
    const wrapper = open()
    await flushPromises()
    expect(wrapper.text()).toContain('0 files and the saved map')
  })

  it('names no map when only an old list is left', async () => {
    localStorage.setItem(list, '{}')
    const wrapper = open()
    await flushPromises()
    expect(wrapper.text()).toContain('0 bookings and 0 files.')
    expect(wrapper.text()).not.toContain('saved map')
  })

  it('stops when another window saved a map after the question', async () => {
    const wrapper = open()
    await flushPromises()
    found = [cache]
    const button = wrapper
      .findAll('button')
      .find((each) => each.text() === 'Delete trip')
    // The question keeps this answer off for a moment, against a double tap.
    await vi.waitFor(() =>
      expect(button?.attributes('disabled')).toBeUndefined(),
    )
    await button?.trigger('click')
    await vi.waitFor(() =>
      expect(wrapper.get('[role="alert"]').text()).toContain(
        'This trip changed.',
      ),
    )
    expect(wrapper.emitted('deleted')).toBeUndefined()
  })
})
