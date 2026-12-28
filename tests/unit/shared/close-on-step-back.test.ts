import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref } from 'vue'
import { createRouter, createWebHistory, RouterView } from 'vue-router'
import { expect, it, vi } from 'vitest'
import { useCloseOnStepBack } from '@/shared/close-on-step-back'

async function openPart() {
  const isOpen = ref(true)
  const close = vi.fn(() => (isOpen.value = false))
  const Page = defineComponent({
    setup() {
      useCloseOnStepBack(() => isOpen.value, close)
      return () => h('p')
    },
  })
  const router = createRouter({
    history: createWebHistory(),
    routes: [
      { path: '/page', component: Page },
      { path: '/:other', component: { render: () => h('p') } },
    ],
  })
  await router.push('/before')
  await router.push('/page')
  mount(RouterView, { global: { plugins: [router] } })
  await flushPromises()
  const path = () => router.currentRoute.value.path
  const back = async () => {
    const isDone = new Promise((done) =>
      window.addEventListener('popstate', done, { once: true }),
    )
    router.back()
    await isDone
    await flushPromises()
    await nextTick()
  }
  return { back, close, path, router }
}

it('closes the open part first, and the next step leaves the page', async () => {
  const { back, close, path } = await openPart()
  await back()
  expect(close).toHaveBeenCalledOnce()
  expect(path()).toBe('/page')
  // The router puts the page back at its place in the history.
  await vi.waitFor(() => expect(location.pathname).toBe('/page'))
  await back()
  expect(close).toHaveBeenCalledOnce()
  expect(path()).toBe('/before')
})

it('lets a tap on a link leave the page', async () => {
  const { close, path, router } = await openPart()
  await router.push('/after')
  expect(close).not.toHaveBeenCalled()
  expect(path()).toBe('/after')
})

it('does nothing outside of a page', () => {
  const Part = defineComponent({
    setup() {
      useCloseOnStepBack(() => true, vi.fn())
      return () => h('p', 'part')
    },
  })
  expect(mount(Part).text()).toBe('part')
})
