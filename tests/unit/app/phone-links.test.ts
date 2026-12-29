import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { receiveLinks } from '@/app/phone-links'
import WaitingLink from '@/app/components/WaitingLink.vue'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { SHARING_KEY, createSharing } from '@/domains/sharing/sharing'
import OpenLinkView from '@/domains/sharing/views/OpenLinkView.vue'
import { device, sampleDevice } from '@test/helpers/backup-device'
import { FakeShareStore, ShareServer } from '@test/helpers/share-server'

type Listener = (data: { url: string }) => void
const phone = vi.hoisted(() => ({
  listener: undefined as Listener | undefined,
  first: '',
}))
vi.mock('@capacitor/core', () => ({
  registerPlugin: () => ({
    addListener: (_name: string, listener: Listener) => {
      phone.listener = listener
      if (phone.first) listener({ url: phone.first })
      return Promise.resolve()
    },
  }),
}))

const send = (url: string) => phone.listener?.({ url })
const old = 'https://tabiki.tetsuhiro.dev/s#'
const current = 'https://tabiki.app/s#'
const cover = 'Someone in your group shared a trip with you.'
const sessions = {
  load: () => ({
    plannerId: 'planner',
    email: 'planner@example.com',
    refreshToken: 'refresh',
    signInId: 'first',
  }),
  save: () => undefined,
}

async function start(cold = false) {
  const server = new ShareServer()
  const planner = await sampleDevice()
  const { publisher } = createSharing(
    planner.db,
    new FakeShareStore(server),
    sessions,
  )
  await publisher.publish('portugal-sample')
  const { linkSecret: secret } = (await publisher.find('portugal-sample'))!
  const { db } = await device()
  const store = new FakeShareStore(server)
  const sharing = createSharing(db, store, sessions)
  const page = { template: '<p>Page</p>' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'trips', component: page },
      { path: '/settings', name: 'settings', component: page },
      { path: '/s', name: 'open-link', component: OpenLinkView },
      { path: '/trips/:slug', name: 'trip-detail', component: page },
    ],
  })
  await router.push(cold ? '/' : '/settings')
  // Memory history has no browser state. A real history remembers the page before /s.
  vi.spyOn(router.options.history, 'state', 'get').mockReturnValue({
    back: cold ? '/' : '/settings',
  })
  const visited: string[] = []
  router.afterEach((to) => {
    visited.push(to.fullPath)
  })
  vi.stubGlobal('Capacitor', { isNativePlatform: () => true })
  vi.stubGlobal('alert', vi.fn())
  const app = mount(
    {
      components: { RouterView, WaitingLink },
      template:
        '<WaitingLink v-if="$route.name !== \'open-link\'" /><RouterView />',
    },
    {
      attachTo: document.body,
      global: {
        plugins: [router],
        provide: {
          [DB_KEY as symbol]: db,
          [SHARING_KEY as symbol]: sharing,
        },
      },
    },
  )
  if (cold) phone.first = current + secret
  await receiveLinks(router)
  const tap = async (label: string) => {
    const button = app
      .findAll('button')
      .find((button) => button.text() === label)
    if (!button) throw new Error(`No button says "${label}".`)
    await button.trigger('click')
    await flushPromises()
  }
  const until = (text: string) =>
    vi.waitFor(() => expect(app.text()).toContain(text))
  return { app, router, server, store, sharing, visited, tap, until, secret }
}

afterEach(() => {
  phone.listener = undefined
  phone.first = ''
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('A trip that the phone receives from a chat', () => {
  it('waits for a tap at a cold start and keeps one trip after a second tap', async () => {
    const { app, router, store, sharing, visited, tap, until, secret } =
      await start(true)
    await until(cover)
    send(old + secret)
    await flushPromises()
    expect(visited).toEqual(['/s'])
    expect(app.html().includes(secret)).toBe(false)
    expect(store.requests).toBe(0)
    await tap('Open trip')
    await vi.waitFor(() =>
      expect(router.currentRoute.value.name).toBe('trip-detail'),
    )
    const path = router.currentRoute.value.fullPath
    send(old + secret)
    await until(cover)
    await tap('Open trip')
    await vi.waitFor(() =>
      expect(router.currentRoute.value.fullPath).toBe(path),
    )
    expect(visited).toEqual(['/s', path, '/s', path])
    expect(visited.join().includes(secret)).toBe(false)
    const copies = await sharing.opener.findAll()
    expect(copies).toHaveLength(1)
    expect(copies[0].linkSecret === secret).toBe(true)
    app.unmount()
  })

  it('uses the same trip as the web and keeps one copy after two quick taps', async () => {
    const { app, router, server, sharing, tap, until, visited, secret } =
      await start()
    const web = createSharing(
      (await device()).db,
      new FakeShareStore(server),
      sessions,
    )
    const opened = await web.opener.open(secret)
    if (opened.kind !== 'opened')
      throw new Error('The web page could not open the trip.')
    expect(await sharing.opener.findAll()).toEqual([])
    send(old + secret)
    send(current + secret)
    await until(cover)
    expect(visited).toEqual(['/s'])
    await tap('Open trip')
    await vi.waitFor(() =>
      expect(router.currentRoute.value.params.slug).toBe(opened.tripId),
    )
    const copy = await sharing.opener.findAll()
    expect(copy.map((trip) => trip.tripId)).toEqual([opened.tripId])
    expect(copy[0].linkSecret === secret).toBe(true)
    app.unmount()
  })

  it('returns to the open page and forgets the link when the person declines', async () => {
    const { app, router, store, tap, until, secret } = await start()
    send(old + secret)
    await until(cover)
    await tap('Not now')
    await vi.waitFor(() =>
      expect(router.currentRoute.value.path).toBe('/settings'),
    )
    await router.push('/s')
    await until('Paste the link')
    expect(store.requests).toBe(0)
    app.unmount()
  })

  it('returns to the unfinished paste when the person declines a chat link', async () => {
    const { app, router, store, tap, until, secret } = await start()
    await router.push('/s')
    await until('Paste the link')
    const input = app.get('input')
    expect(input.attributes('type')).toBe('text')
    expect(input.attributes('autocomplete')).toBe('off')
    expect(input.attributes('autocorrect')).toBe('off')
    expect(input.classes()).toContain('private-link')
    await input.setValue('Half a link')
    send(current + secret)
    await until(cover)
    expect(app.find('input').exists()).toBe(false)
    await tap('Not now')
    await until('Paste the link')
    expect(app.get('input').element.value).toBe('Half a link')
    send(old + secret)
    await until(cover)
    router.back()
    await until('Paste the link')
    expect(app.get('input').element.value).toBe('Half a link')
    expect(store.requests).toBe(0)
    app.unmount()
  })

  it('forgets the last retry when a different cover arrives', async () => {
    const { app, router, store, tap, until, secret } = await start()
    await router.push('/s')
    store.faults = ['offline']
    await app.get('input').setValue(current + secret)
    await app.get('form').trigger('submit')
    await until('There is no signal')
    send(old + 'cut')
    await until(cover)
    await tap('Open trip')
    await until('This link is not complete')
    expect(store.requests).toBe(1)
    app.unmount()
  })

  it('retries the chat link while a different paste waits', async () => {
    const { app, router, store, tap, until, secret } = await start()
    await router.push('/s')
    await app.get('input').setValue('Half a link')
    send(old + secret)
    await until(cover)
    store.faults = ['offline']
    await tap('Open trip')
    await until('There is no signal')
    await tap('Try again')
    await vi.waitFor(() =>
      expect(router.currentRoute.value.name).toBe('trip-detail'),
    )
    expect(store.requests).toBe(2)
    app.unmount()
  })

  it('keeps a window and its words until the person finishes writing', async () => {
    const { app, router, store, tap, until, secret } = await start()
    const form = document.createElement('div')
    form.setAttribute('role', 'dialog')
    form.innerHTML = '<input value="Half a thought">'
    document.body.append(form)
    for (let i = 1; i < 50; i++) send(old + String(i).padStart(43, 'a'))
    send(current + secret)
    send(current + secret)
    await until('Open shared trip')
    expect(alert).toHaveBeenCalledOnce()
    expect(form.querySelector('input')?.value).toBe('Half a thought')
    expect(router.currentRoute.value.path).toBe('/settings')
    form.remove()
    await tap('Open shared trip')
    await until(cover)
    expect(store.requests).toBe(0)
    await tap('Open trip')
    await vi.waitFor(() =>
      expect(router.currentRoute.value.name).toBe('trip-detail'),
    )
    app.unmount()
  })

  it('keeps the link when the guard of a changed page says to stay', async () => {
    const { app, router, tap, until, secret } = await start()
    const stop = router.beforeEach(() => false)
    send(current + secret)
    await until('Open shared trip')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/settings')
    stop()
    await tap('Open shared trip')
    await until(cover)
    app.unmount()
  })

  it('shows the same message as the web after a stop and lets the person leave', async () => {
    const { app, server, tap, until, secret } = await start()
    const [id] = server.shares.keys()
    server.accept(id, { state: 'stopped', version: 2 })
    send(old + secret)
    await until(cover)
    await tap('Open trip')
    await until('The planner stopped this link')
    await tap('Not now')
    await until('Page')
    app.unmount()
  })

  it('does not open the first trip over a second link that just came in', async () => {
    const { app, router, store, sharing, tap, until, secret } = await start()
    let release = () => {}
    store.delay = new Promise<void>((resolve) => (release = resolve))
    send(current + secret)
    await until(cover)
    await tap('Open trip')
    await vi.waitFor(() => expect(store.requests).toBe(1))
    send(old + secret)
    await flushPromises()
    expect(app.text()).toContain('Opening…')
    expect(store.requests).toBe(1)
    send(current + 'short')
    await vi.waitFor(() => expect(app.text()).not.toContain('Opening…'))
    await tap('Open trip')
    await until('This link is not complete')
    release()
    await vi.waitFor(async () =>
      expect(await sharing.opener.findAll()).toHaveLength(1),
    )
    expect(app.text()).toContain('This link is not complete')
    expect(router.currentRoute.value.path).toBe('/s')
    app.unmount()
  })

  it.each(['different', 'same'])(
    'handles a %s link while the first trip page loads',
    async (kind) => {
      const { app, router, store, tap, until, secret } = await start()
      let loading = false
      let finish = () => {}
      const page = new Promise<void>((resolve) => (finish = resolve))
      router.beforeResolve(async (to) => {
        if (to.name !== 'trip-detail') return
        loading = true
        await page
      })
      send(current + secret)
      await until(cover)
      await tap('Open trip')
      await vi.waitFor(() => expect(loading).toBe(true))
      send(old + (kind === 'same' ? secret : 'cut'))
      await flushPromises()
      finish()
      await vi.waitFor(() =>
        expect(router.currentRoute.value.name).toBe('trip-detail'),
      )
      if (kind === 'different') {
        await until('Open shared trip')
        await tap('Open shared trip')
        await until(cover)
        await tap('Open trip')
        await until('This link is not complete')
      } else {
        expect(app.text()).not.toContain('Open shared trip')
      }
      expect(store.requests).toBe(1)
      app.unmount()
    },
  )

  it('offers the same link again after an error, with a fresh choice', async () => {
    const { app, server, router, store, tap, until, secret } = await start()
    const [[id, live]] = server.shares
    server.shares.delete(id)
    send(current + secret)
    await until(cover)
    await tap('Open trip')
    await until('This trip is not online')
    server.shares.set(id, live)
    send(current + secret)
    await until(cover)
    expect(store.requests).toBe(1)
    await tap('Open trip')
    await vi.waitFor(() =>
      expect(router.currentRoute.value.name).toBe('trip-detail'),
    )
    expect(store.requests).toBe(2)
    app.unmount()
  })

  it.each([
    'https://tabiki.app/s?from=chat',
    'https://tabiki.tetsuhiro.dev/s/?next=https://example.invalid/&from=chat',
  ])('discards the query in %s and keeps the fragment', async (url) => {
    const { app, visited, store, tap, until, secret, sharing } = await start()
    send(url + '#' + secret)
    await until(cover)
    expect(visited).toEqual(['/s'])
    expect(store.requests).toBe(0)
    await tap('Open trip')
    await vi.waitFor(async () =>
      expect((await sharing.opener.findAll())[0]?.linkSecret === secret).toBe(
        true,
      ),
    )
    expect(store.requests).toBe(1)
    app.unmount()
  })

  it('accepts only the two Tabiki addresses and the share page', async () => {
    const { app, visited, store, secret } = await start()
    for (const wrong of [
      'https://tabiki.app.example/s',
      'https://tabiki.app@other.example/s',
      'https://someone@tabiki.app/s',
      'https://tabiki.app:8080/s',
      'https://tabiki.app/settings',
      'https://tabiki.app/s/another',
      'intent://tabiki.app/s',
      'file:///s',
      'https://tabiki.app/setting?next=/s',
      'https://tabiki.app/s?from=chat\nother',
      'bad address',
    ])
      send(wrong + '#' + secret)
    await flushPromises()
    expect(visited).toEqual([])
    expect(store.requests).toBe(0)
    app.unmount()
  })
})
