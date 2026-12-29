import { flushPromises, mount } from '@vue/test-utils'
import { routerKey } from 'vue-router'
import { afterEach, expect, it, vi } from 'vitest'
import LicencesView from '../LicencesView.vue'

function list(version: string) {
  return {
    parts: [{ name: 'Example', version, licence: 'MIT', text: 0 }],
    texts: ['The terms stay as text. <b>Read them here.</b>'],
  }
}

async function open(web: unknown, native: unknown, back?: string) {
  const read = vi.fn((url: string) =>
    Promise.resolve({
      ok: true,
      json: () => Promise.resolve(url.startsWith('/web') ? web : native),
    }),
  )
  vi.stubGlobal('fetch', read)
  const router = {
    options: { history: { state: { back } } },
    replace: vi.fn(),
    back: vi.fn(),
  }
  const view = mount(LicencesView, {
    global: { provide: { [routerKey]: router } },
  })
  await flushPromises()
  expect(read.mock.calls).toEqual([
    ['/web-licences.json'],
    ['/native-licences.json'],
  ])
  return { view, router }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

it('shows one copy of a package that both builds use', async () => {
  const { view } = await open(list('1'), list('1'))
  expect(view.findAll('details')).toHaveLength(1)
  const row = view.get('details')
  row.element.open = true
  await row.trigger('toggle')
  expect(row.text()).toContain('<b>Read them here.</b>')
  expect(row.find('b').exists()).toBe(false)
})

it('keeps two versions and lets a reader find either by version', async () => {
  const { view } = await open(list('1.0'), list('2.0'))
  expect(view.findAll('summary')).toHaveLength(2)
  await view.get('input').setValue('2.0')
  expect(view.findAll('summary')).toHaveLength(1)
  expect(view.get('summary').text()).toContain('2.0')
  await view.get('input').setValue('none')
  expect(view.get('[role="status"]').text()).toContain('No part')
})

it('reports a missing licence and hides the incomplete list', async () => {
  const { view } = await open(list('1'), { ...list('2'), texts: [] })
  expect(view.find('summary').exists()).toBe(false)
  expect(view.get('[role="alert"]').text()).toContain('licences')
})

it('goes back one page when Settings opened the list', async () => {
  const { view, router } = await open(list('1'), list('2'), '/settings')
  await view.get('button').trigger('click')
  expect(router.back).toHaveBeenCalledOnce()
  expect(router.replace).not.toHaveBeenCalled()
})

it('opens Settings even if the phone restored just this page', async () => {
  const { view, router } = await open(list('1'), list('2'))
  await view.get('button').trigger('click')
  expect(router.replace).toHaveBeenCalledWith('/settings')
  expect(router.back).not.toHaveBeenCalled()
})
