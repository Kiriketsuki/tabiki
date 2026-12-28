import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import FollowedTripRow from '@/domains/sharing/components/FollowedTripRow.vue'
import { useFollowedChanges } from '@/domains/sharing/followed-changes'
import { createSharing, SHARING_KEY } from '@/domains/sharing/sharing'
import { device, sampleDevice } from '@test/helpers/backup-device'
import { FakeShareStore, ShareServer } from '@test/helpers/share-server'

const SESSION = {
  plannerId: 'planner',
  email: 'planner@example.com',
  refreshToken: 'refresh',
  signInId: 'first',
}
const sessions = { load: () => SESSION, save: () => undefined }

/** Opens the trip of a link and shows its bar on a page that listens. */
async function openRow() {
  const server = new ShareServer()
  const planner = await sampleDevice()
  const store = new FakeShareStore(server)
  const { publisher } = createSharing(planner.db, store, sessions)
  await publisher.publish('portugal-sample')
  const { linkSecret } = (await publisher.find('portugal-sample'))!

  const { db } = await device()
  const sharing = createSharing(db, new FakeShareStore(server), sessions)
  const result = await sharing.opener.open(linkSecret)
  if (result.kind !== 'opened') throw new Error('The link did not open')
  const { tripId } = result
  const heard: string[] = []
  const page = mount(
    {
      setup() {
        useFollowedChanges((_id, change) => heard.push(change))
        return () => h(FollowedTripRow, { db, tripId })
      },
    },
    { global: { provide: { [SHARING_KEY as symbol]: sharing } } },
  )
  await vi.waitFor(async () => {
    await flushPromises()
    expect(page.text()).toContain('Published')
  })
  const comeBack = () => document.dispatchEvent(new Event('visibilitychange'))
  return { page, heard, comeBack, opener: sharing.opener, tripId }
}

describe('the bar of a shared trip', () => {
  beforeEach(() => setActivePinia(createPinia()))
  afterEach(() => vi.restoreAllMocks())

  it('tells the page when another window removed the trip', async () => {
    const { heard, comeBack, opener, tripId } = await openRow()
    comeBack()
    await flushPromises()
    expect(heard).toEqual([])

    await opener.remove(tripId)
    comeBack()
    await vi.waitFor(() => expect(heard).toEqual(['removed']))
    comeBack()
    await flushPromises()
    expect(heard).toEqual(['removed'])
  })

  it.each([
    ['Safari', 'Version/26.0 Mobile/15E148 Safari/604.1', true],
    ['Chrome', 'CriOS/143.0.0.0 Mobile/15E148 Safari/604.1', false],
  ])(
    'shows the steps for the home screen in %s: %s',
    async (_name, rest, is) => {
      vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
        `Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) ${rest}`,
      )
      const { page } = await openRow()
      expect(page.text().includes('Keep this trip for flight mode')).toBe(is)
    },
  )
})
