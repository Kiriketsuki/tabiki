import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { createSharing, SHARING_KEY } from '@/domains/sharing/sharing'
import { secretFromPaste } from '@/domains/sharing/services/open-messages'
import { ShareStoreError } from '@/domains/sharing/services/share-store'
import OpenLinkView from '@/domains/sharing/views/OpenLinkView.vue'
import { device, sampleDevice } from '@test/helpers/backup-device'
import { FakeShareStore, ShareServer } from '@test/helpers/share-server'

const SESSION = {
  plannerId: 'planner',
  email: 'planner@example.com',
  refreshToken: 'refresh',
  signInId: 'first',
}
const sessions = { load: () => SESSION, save: () => undefined }

/** One planner publishes the sample trip. The result is the link secret. */
async function publish(server: ShareServer): Promise<string> {
  const { db } = await sampleDevice()
  const { publisher } = createSharing(db, new FakeShareStore(server), sessions)
  await publisher.publish('portugal-sample')
  return (await publisher.find('portugal-sample'))!.linkSecret
}

async function openPage(hash: string, server = new ShareServer()) {
  const { db } = await device()
  const store = new FakeShareStore(server)
  const requests = vi.spyOn(store, 'get')
  const page = { template: '<i />' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/s', component: OpenLinkView },
      { path: '/trips/:slug', name: 'trip-detail', component: page },
    ],
  })
  await router.push(`/s${hash}`)
  const wrapper = mount(RouterView, {
    global: {
      plugins: [router],
      provide: {
        [DB_KEY as symbol]: db,
        [SHARING_KEY as symbol]: createSharing(db, store, sessions),
      },
    },
  })
  const settled = () =>
    vi.waitFor(async () => {
      await flushPromises()
      expect(wrapper.text()).not.toContain('Opening…')
    })
  const tap = async () => {
    await wrapper.find('button').trigger('click')
    await settled()
  }
  const paste = async (text: string) => {
    await wrapper.find('input').setValue(text)
    await wrapper.find('form').trigger('submit')
    await settled()
  }
  return { wrapper, router, store, requests, tap, paste }
}

describe('OpenLinkView', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('shows a cover with one button, and loads nothing before the tap', async () => {
    const server = new ShareServer()
    const secret = await publish(server)
    const { wrapper, requests, tap, router } = await openPage(
      `#${secret}`,
      server,
    )
    expect(wrapper.find('h1').text()).toBe(
      'Someone in your group shared a trip with you.',
    )
    expect(wrapper.text()).toContain('You need no account.')
    expect(wrapper.findAll('button, a, input')).toHaveLength(1)
    expect(requests).not.toHaveBeenCalled()

    await tap()
    expect(router.currentRoute.value.path).toMatch(
      /^\/trips\/shared-[0-9a-f]{32}$/,
    )
    expect(router.currentRoute.value.fullPath).not.toContain(secret)
  })

  it.each([
    ['#abc', 'This link is not complete', 'Copy the whole link'],
    [`#${'A'.repeat(43)}`, 'This trip is not online', 'Ask the person'],
  ])('explains the link %s', async (hash, title, nextStep) => {
    const { wrapper, tap } = await openPage(hash)
    await tap()
    expect(wrapper.find('h1').text()).toBe(title)
    expect(wrapper.find('[role=alert]').text()).toContain(nextStep)
  })

  it.each([
    ['a browser', false, 1],
    ['a phone app', true, 0],
  ])(
    'checks early contact with the server in %s',
    async (_name, isApp, count) => {
      document.head.innerHTML = ''
      vi.stubGlobal('Capacitor', { isNativePlatform: () => isApp })
      const server = new ShareServer()
      const secret = await publish(server)
      const { requests } = await openPage(`#${secret}`, server)
      const ways = document.head.querySelectorAll('link[rel="preconnect"]')
      expect(ways).toHaveLength(count)
      // The server learns nothing about the link before the tap.
      expect(document.head.innerHTML).not.toContain(secret)
      expect(requests).not.toHaveBeenCalled()
    },
  )

  it('lets the person paste the whole link after a cut one', async () => {
    const server = new ShareServer()
    const secret = await publish(server)
    const { tap, paste, router } = await openPage('#abc', server)
    await tap()
    await paste(` https://tabiki.example/s#${secret}\n`)
    expect(router.currentRoute.value.name).toBe('trip-detail')
  })

  it('asks for the link when the address has none', async () => {
    const { wrapper, requests } = await openPage('')
    expect(wrapper.find('h1').text()).toBe('Open a shared trip')
    expect(wrapper.find('input').exists()).toBe(true)
    expect(requests).not.toHaveBeenCalled()
  })

  it.each(['#abc', ''])(
    'retries the full paste after a lost signal with an initial fragment of "%s"',
    async (hash) => {
      const server = new ShareServer()
      const secret = await publish(server)
      const { wrapper, store, tap, paste, router } = await openPage(
        hash,
        server,
      )
      if (hash) await tap()
      store.faults = ['offline']
      await paste('https://tabiki.app/s#' + secret)
      expect(wrapper.find('h1').text()).toBe('There is no signal')
      expect(wrapper.find('button').text()).toBe('Try again')
      await tap()
      expect(router.currentRoute.value.name).toBe('trip-detail')
      expect(store.requests).toBe(2)
      expect(router.currentRoute.value.fullPath.includes(secret)).toBe(false)
    },
  )

  it.each([
    ['offline', 'There is no signal'],
    ['unavailable', 'The server cannot answer now'],
  ] as const)('offers a second try after "%s"', async (fault, title) => {
    const server = new ShareServer()
    const secret = await publish(server)
    const { wrapper, store, tap, router } = await openPage(`#${secret}`, server)
    store.faults = [fault]
    await tap()
    expect(wrapper.find('h1').text()).toBe(title)
    expect(wrapper.find('button').text()).toBe('Try again')
    await tap()
    expect(router.currentRoute.value.name).toBe('trip-detail')
  })

  it('says when the planner stopped the link, and offers no useless button', async () => {
    const server = new ShareServer()
    const secret = await publish(server)
    const [id] = server.shares.keys()
    server.shares.set(id, { version: 2, state: 'stopped' })
    const { wrapper, tap } = await openPage(`#${secret}`, server)
    await tap()
    expect(wrapper.find('h1').text()).toBe('The planner stopped this link')
    expect(wrapper.find('button').exists()).toBe(false)
    // The promise about this phone belongs only to a link that can open.
    expect(wrapper.text()).not.toContain('Tabiki saves the trip')
  })

  it('never writes the secret into a log', async () => {
    const lines: string[] = []
    vi.spyOn(console, 'error').mockImplementation((...parts: unknown[]) => {
      lines.push(parts.map((part) => String(part)).join(' '))
    })
    const secret = 'A'.repeat(43)
    const { wrapper, store, tap } = await openPage(`#${secret}`)
    vi.spyOn(store, 'get').mockRejectedValue(new Error(`Unexpected: ${secret}`))
    await tap()
    expect(wrapper.find('h1').text()).toBe('This trip did not open')
    expect(lines).toHaveLength(1)
    expect(lines.join()).not.toContain(secret)
    expect(new ShareStoreError('offline').message).not.toContain(secret)
  })
})

describe('secretFromPaste', () => {
  it.each([
    ['https://tabiki.example/s#abc', 'abc'],
    ['  Our trip: https://tabiki.example/s#abc \n', 'abc'],
    ['abc', 'abc'],
    ['https://tabiki.example/s', 'https://tabiki.example/s'],
  ])('reads %j', (text, secret) => {
    expect(secretFromPaste(text)).toBe(secret)
  })
})
