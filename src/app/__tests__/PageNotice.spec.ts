import { nextTick, type Ref } from 'vue'
import { mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { pageState } from '@/app/page-files'
import { updateReady, updating } from '@/app/app-update'
import OfflineBanner from '@/shared/ui/OfflineBanner.vue'
import PageNotice from '@/app/components/PageNotice.vue'

vi.mock('@/app/page-files', async () => ({
  pageState: (await import('vue')).ref('missing'),
  loadWantedPage: vi.fn(),
}))
vi.mock('@/app/app-update', async () => ({
  updateReady: (await import('vue')).ref(true),
  updating: (await import('vue')).ref(false),
  updateApp: vi.fn(),
}))

it('shows only the missing page message while an update waits', () => {
  const notice = mount(PageNotice)
  expect(notice.get('[role=alert]').text()).toContain('Try again')
  expect(notice.findAll('button')).toHaveLength(1)
  expect(notice.text()).not.toContain('Update')
  notice.unmount()
})

it('keeps the same live text for a slow page and an update, outside the button', async () => {
  const state = pageState as Ref<string>
  const ready = updateReady as Ref<boolean>
  const busy = updating as Ref<boolean>
  state.value = 'ready'
  ready.value = false
  const view = mount(PageNotice)
  const line = view.get('[aria-live="polite"]')
  expect(line.text()).toBe('')
  state.value = 'slow'
  await nextTick()
  expect(line.text()).toBe('Loading…')
  ready.value = true
  state.value = 'ready'
  await nextTick()
  expect(line.text()).toBe('A new version of Tabiki is ready.')
  busy.value = true
  await nextTick()
  expect(view.get('[aria-live]').element).toBe(line.element)
  expect(line.find('button').exists()).toBe(false)
  expect(view.get('button').attributes('disabled')).toBeDefined()
  view.unmount()
  state.value = 'missing'
  busy.value = false
})

it.each(['a slow page', 'a lost signal'])(
  'keeps the update in view without saying it again after %s',
  async (pause) => {
    const state = pageState as Ref<string>
    const ready = updateReady as Ref<boolean>
    const words = 'A new version of Tabiki is ready.'
    state.value = 'ready'
    ready.value = false
    const view = mount(PageNotice)
    try {
      const line = view.get('[aria-live="polite"]')
      ready.value = true
      await nextTick()
      expect(line.text()).toBe(words)
      if (pause === 'a slow page') state.value = 'slow'
      else ready.value = false
      await nextTick()
      expect(line.text()).toBe(pause === 'a slow page' ? 'Loading…' : '')
      expect(view.find('button').exists()).toBe(false)

      state.value = 'ready'
      ready.value = true
      await nextTick()
      expect(view.get('button').text()).toBe('Update')
      expect(view.text()).toContain(words)
      expect(view.get('[aria-live]').element).toBe(line.element)
      expect(line.text()).toBe('')
    } finally {
      view.unmount()
      ready.value = true
      state.value = 'missing'
    }
  },
)

it('says once when the signal changes, even with a second event', async () => {
  vi.useFakeTimers()
  const view = mount(OfflineBanner)
  try {
    const line = view.get('[aria-live="polite"]')
    const signal = async (event: string) => {
      window.dispatchEvent(new Event(event))
      await nextTick()
    }
    await signal('online')
    expect(line.text()).toBe('')
    await signal('offline')
    await signal('offline')
    expect(line.text()).toBe(
      'No signal. Tabiki saves everything on this device.',
    )
    expect(line.find('[role="status"]').exists()).toBe(false)
    await signal('online')
    expect(line.text()).toBe('The signal is back.')
    await vi.advanceTimersByTimeAsync(2600)
    await signal('online')
    expect(line.text()).toBe('')
  } finally {
    view.unmount()
    vi.useRealTimers()
  }
})
