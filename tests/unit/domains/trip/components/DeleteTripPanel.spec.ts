import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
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
