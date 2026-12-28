import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { defineComponent } from 'vue'
import { tellFollowedChange } from '@/domains/sharing/followed-changes'
import { useSavedTrip } from '@/domains/today/composables/use-saved-trip'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { sampleDevice } from '@test/helpers/backup-device'

const TRIP = 'portugal-sample'
let phone: Awaited<ReturnType<typeof sampleDevice>>
let saved: ReturnType<typeof useSavedTrip>['saved']

beforeEach(async () => {
  phone = await sampleDevice()
  mount(
    defineComponent({
      setup() {
        saved = useSavedTrip(TRIP).saved
        return () => null
      },
    }),
    { global: { provide: { [DB_KEY as symbol]: phone.db } } },
  )
  await expect.poll(() => saved.value.status).toBe('ready')
})
afterEach(() => phone.sql.close())

describe('a shared trip on the Today screen', () => {
  it('reads a new version of the plan', async () => {
    phone.sql.exec("UPDATE trips SET name = 'New plan'")
    tellFollowedChange(TRIP, 'updated')
    await flushPromises()
    await expect
      .poll(() => saved.value.status === 'ready' && saved.value.trip.trip.name)
      .toBe('New plan')
  })

  it('keeps the true reason when the planner stops the link', async () => {
    tellFollowedChange(TRIP, 'stopped')
    expect(saved.value.status).toBe('stopped')
    // The next check only finds that the trip is gone.
    tellFollowedChange(TRIP, 'removed')
    await flushPromises()
    expect(saved.value.status).toBe('stopped')
  })

  it('leaves the page alone when another trip goes away', () => {
    tellFollowedChange('second', 'removed')
    expect(saved.value.status).toBe('ready')
  })
})
