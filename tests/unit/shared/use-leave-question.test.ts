import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h, ref } from 'vue'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { describe, expect, it, vi } from 'vitest'
import { useLeaveQuestion } from '@/shared/use-leave-question'

async function open({ changed = true, saving = false } = {}) {
  const isChanged = ref(changed)
  const isSaving = ref(saving)
  const close = vi.fn()
  let question!: ReturnType<typeof useLeaveQuestion>
  const Form = defineComponent({
    setup() {
      question = useLeaveQuestion({
        isChanged: () => isChanged.value,
        isSaving: () => isSaving.value,
        close,
      })
      return () => h('input')
    },
  })
  const Other = { render: () => h('p', 'other') }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/form', component: Form },
      { path: '/:other', component: Other },
    ],
  })
  await router.push('/form')
  mount(RouterView, { global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  const go = async (path: string) => {
    await router.push(path)
    await flushPromises()
    return router.currentRoute.value.path
  }
  return { question, isChanged, isSaving, close, go, router }
}

describe('The question before a form drops its words', () => {
  it('asks nothing when nobody changed anything', async () => {
    const { question, close, go } = await open({ changed: false })
    question.tryClose()
    expect(close).toHaveBeenCalledOnce()
    expect(await go('/trips')).toBe('/trips')
  })

  it('holds the page, and goes on after "Leave"', async () => {
    const { question, go, router } = await open()
    expect(await go('/trips')).toBe('/form')
    expect(question.asksToLeave.value).toBe(true)

    question.leave()
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/trips')
  })

  it('closes only itself when the person takes the same way again', async () => {
    const { question, go } = await open()
    await go('/trips')
    expect(await go('/trips')).toBe('/form')
    expect(question.asksToLeave.value).toBe(false)
  })

  it('follows the last way when the person takes another one', async () => {
    const { question, go, router } = await open()
    await go('/trips')
    await go('/settings')
    expect(question.asksToLeave.value).toBe(true)

    question.leave()
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/settings')
  })

  it('closes the form after "Leave", and asks again the next time', async () => {
    const { question, close } = await open()
    question.tryClose()
    expect(close).not.toHaveBeenCalled()
    question.leave()
    await flushPromises()
    expect(close).toHaveBeenCalledOnce()

    question.tryClose()
    expect(question.asksToLeave.value).toBe(true)
  })

  it('goes away with a save, and when the person takes the change back', async () => {
    const { question, isChanged, isSaving, go } = await open()
    await go('/trips')
    isSaving.value = true
    await flushPromises()
    expect(question.asksToLeave.value).toBe(false)

    isSaving.value = false
    await go('/trips')
    expect(question.asksToLeave.value).toBe(true)
    isChanged.value = false
    await flushPromises()
    expect(question.asksToLeave.value).toBe(false)
  })

  it('keeps the page without a question while a save runs', async () => {
    const { question, go } = await open({ saving: true })
    expect(await go('/trips')).toBe('/form')
    expect(question.asksToLeave.value).toBe(false)
  })
})
