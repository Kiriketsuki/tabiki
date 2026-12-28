import { afterEach, expect, it, vi } from 'vitest'
import { createRouter, createWebHistory } from 'vue-router'
import { closeBeforeStepBack } from '@/app/step-back'

const component = { template: '<p />' }

/** Opens "/list" and then "/plan" with some windows. Escape closes the last one. */
async function openPlan(windows: number) {
  const router = createRouter({
    history: createWebHistory(),
    routes: [{ path: '/:page', component }],
  })
  closeBeforeStepBack(router)
  await router.push('/list')
  await router.push('/plan')
  document.body.innerHTML = '<div role="dialog"></div>'.repeat(windows)
  const closeOne = ({ key }: KeyboardEvent) => {
    if (key === 'Escape')
      [...document.querySelectorAll('[role="dialog"]')].at(-1)?.remove()
  }
  window.addEventListener('keydown', closeOne)
  const page = () => router.currentRoute.value.path
  const open = () => document.querySelectorAll('[role="dialog"]').length
  const settled = () => new Promise((done) => setTimeout(done, 500))
  return { router, page, open, settled }
}
afterEach(() => (document.body.innerHTML = ''))

it('closes one window with each step, and the last step leaves the page', async () => {
  const { router, page, open, settled } = await openPlan(2)
  for (const left of [1, 0]) {
    router.back()
    await settled()
    expect(open()).toBe(left)
    expect(page()).toBe('/plan')
    expect(location.pathname).toBe('/plan')
  }
  router.back()
  await vi.waitFor(() => expect(page()).toBe('/list'))
})

it('keeps its place in the history after two quick steps', async () => {
  const { router, page, settled } = await openPlan(9)
  router.back()
  router.back()
  await settled()
  await settled()
  expect(page()).toBe('/plan')
  expect(location.pathname).toBe('/plan')
})

it('lets a tap on a link leave with a window open', async () => {
  const { router, page, open } = await openPlan(1)
  await router.push('/settings')
  expect(page()).toBe('/settings')
  expect(open()).toBe(1)
})
