import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineAsyncComponent, h } from 'vue'
import FollowedTripRow from '@/domains/sharing/components/FollowedTripRow.vue'
import FollowedTripSpace from '@/domains/sharing/components/FollowedTripSpace.vue'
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
  const reopen = () => mount(FollowedTripRow, { props: { db, tripId } })
  const { opener } = sharing
  return { page, heard, comeBack, opener, tripId, linkSecret, reopen }
}

describe('the bar of a shared trip', () => {
  beforeEach(() => setActivePinia(createPinia()))
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    localStorage.clear()
  })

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
  it('shows the way to the browser in Telegram until the person hides it', async () => {
    vi.stubGlobal('TelegramWebviewProxy', {})
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) Version/18.6 Mobile/22G86 Safari/604.1',
    )
    const { page, linkSecret, reopen } = await openRow()
    const line = 'To keep this trip for flight mode, open it in Safari first.'
    expect(page.text()).toContain(line)
    expect(page.text()).not.toContain('Add to Home Screen')
    const way = page.findAll('a').find((a) => a.text() === 'Open in Safari')
    expect(way?.attributes('href')).toMatch(
      new RegExp(`^x-safari-https?://[^#]+/s#${linkSecret}$`),
    )

    // Two more lines would push the days off the first screen.
    expect(page.text()).not.toContain('Nothing opens?')
    way!.element.addEventListener('click', (event) => event.preventDefault())
    await way!.trigger('click')
    expect(page.text()).toContain('Nothing opens? Tap "Copy link" above.')

    const hide = page.findAll('button').find((b) => b.text() === 'Hide this')
    await hide!.trigger('click')
    expect(page.text()).not.toContain(line)
    const again = reopen()
    await vi.waitFor(() => expect(again.text()).toContain('Published'))
    expect(again.text()).not.toContain(line)
  })

  it('shows only the steps in a window of another app on Android', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (Linux; Android 16; K; wv) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36',
    )
    const { page } = await openRow()
    expect(page.text()).toContain('open it in your browser first.')
    expect(page.text()).toContain('Then open your browser and paste the link.')
    expect(page.find('a').exists()).toBe(false)
  })

  it('keeps its room while its code and its trip are on the way', async () => {
    const bar = mount(
      defineAsyncComponent({
        loader: () => new Promise<never>(() => {}),
        loadingComponent: FollowedTripSpace,
        delay: 0,
      }),
      { attrs: { db: {}, tripId: 'shared-1', class: 'today-shared' } },
    )
    expect(bar.classes()).toEqual(
      expect.arrayContaining(['followed-row--coming', 'today-shared']),
    )
    expect(bar.attributes('db')).toBeUndefined()
    expect(bar.findAll('button').map((button) => button.text())).toEqual([
      'Check now',
      'Copy link',
    ])

    // The same parts stand there when the trip comes, now with their words.
    const { page } = await openRow()
    const shape = (part: typeof bar | typeof page) =>
      part.findAll('*').map(({ element }) => element.tagName)
    expect(shape(page)).toEqual(shape(bar))
    expect(page.get('section').classes()).toEqual(['followed-row'])
  })
})
