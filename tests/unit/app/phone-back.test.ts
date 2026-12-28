import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { goBack } from '@/app/phone-back'
import { usePinDropStore } from '@/domains/map/stores/use-pin-drop-store'

const component = { template: '<p />' }
let router: Router
let keys: string[]
const listen = ({ key }: KeyboardEvent) => keys.push(key)

beforeEach(async () => {
  setActivePinia(createPinia())
  keys = []
  window.addEventListener('keydown', listen)
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'trips', component },
      { path: '/trips/a', name: 'trip-detail', component },
    ],
  })
  await router.push('/trips/a')
})
afterEach(() => {
  window.removeEventListener('keydown', listen)
  document.body.innerHTML = ''
})

describe('The back button of Android', () => {
  it.each([
    '<div role="dialog"></div>',
    '<button class="radial-fab__button" aria-expanded="true"></button>',
    '<button class="date-field__icon-button" aria-expanded="true"></button>',
  ])('closes only the top window with Escape: %s', (html) => {
    document.body.innerHTML = html
    const back = vi.spyOn(router, 'back')
    expect(goBack(router)).toBe('closed')
    expect(keys).toEqual(['Escape'])
    expect(back).not.toHaveBeenCalled()
  })

  it('ends the choice of a place on the map', () => {
    usePinDropStore().activate()
    expect(goBack(router)).toBe('closed')
    expect(keys).toEqual(['Escape'])
  })

  it('asks a window of the browser first, because it can be busy', () => {
    const dialog = document.createElement('dialog')
    dialog.setAttribute('open', '')
    const close = vi.fn()
    dialog.close = close
    document.body.append(dialog)
    const refuse = (event: Event) => event.preventDefault()
    dialog.addEventListener('cancel', refuse)
    expect(goBack(router)).toBe('closed')
    expect(close).not.toHaveBeenCalled()
    dialog.removeEventListener('cancel', refuse)
    expect(goBack(router)).toBe('closed')
    expect(close).toHaveBeenCalledOnce()
  })

  it('goes to the page before, and leaves an open list alone', () => {
    document.body.innerHTML = '<button aria-expanded="true"></button>'
    const back = vi.spyOn(router, 'back')
    vi.spyOn(router.options.history, 'state', 'get').mockReturnValue({
      back: '/',
    })
    expect(goBack(router)).toBe('page')
    expect(back).toHaveBeenCalledOnce()
    expect(keys).toEqual([])
  })

  it('goes to the list of trips when the app opened on a trip', async () => {
    vi.spyOn(router.options.history, 'state', 'get').mockReturnValue({})
    expect(goBack(router)).toBe('page')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('trips'))
    expect(goBack(router)).toBe('leave')
  })

  it('leaves the app from the list of trips, also with a page before it', async () => {
    await router.push('/')
    vi.spyOn(router.options.history, 'state', 'get').mockReturnValue({
      back: '/trips/a',
    })
    expect(goBack(router)).toBe('leave')
  })
})
