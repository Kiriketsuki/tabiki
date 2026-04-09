import { defineComponent, nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useTimelineVisibility } from '@/domains/itinerary/composables/use-timeline-visibility'

const storageMap = new Map<string, string>()
const mockSessionStorage = {
  getItem: vi.fn((key: string) => storageMap.get(key) ?? null),
  setItem: vi.fn((key: string, value: string) => storageMap.set(key, value)),
}

Object.defineProperty(window, 'sessionStorage', { value: mockSessionStorage })

function mountHarness() {
  let api!: ReturnType<typeof useTimelineVisibility>

  const wrapper = mount(
    defineComponent({
      setup() {
        const scrollTarget = ref<HTMLElement | null>(null)
        api = useTimelineVisibility({
          scrollTarget,
          idleMs: 5_000,
          revealOffsetPx: 64,
          fastScrollVelocityPxPerMs: 1.5,
        })

        return { scrollTarget }
      },
      template: '<div ref="scrollTarget" data-testid="scroll-target"></div>',
    }),
  )

  return {
    wrapper,
    api,
    scrollTarget: wrapper.get('[data-testid="scroll-target"]')
      .element as HTMLElement,
  }
}

describe('useTimelineVisibility', () => {
  beforeEach(() => {
    storageMap.clear()
    mockSessionStorage.getItem.mockClear()
    mockSessionStorage.setItem.mockClear()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('auto-hides after the idle timeout when the strip is not pinned', async () => {
    const { api } = mountHarness()
    await nextTick()

    expect(api.isVisible.value).toBe(true)

    vi.advanceTimersByTime(5_000)
    await nextTick()

    expect(api.isVisible.value).toBe(false)
  })

  it('stays visible while pinned and persists the pin state for the session', async () => {
    const { api } = mountHarness()
    await nextTick()

    api.setPinned(true)
    vi.advanceTimersByTime(5_000)
    await nextTick()

    expect(api.isVisible.value).toBe(true)
    expect(api.isPinned.value).toBe(true)
    expect(storageMap.get('trkip:timeline-strip:pinned')).toBe('true')
  })

  it('hides immediately on fast scroll velocity', async () => {
    const { api, scrollTarget } = mountHarness()
    await nextTick()

    let now = 1
    vi.spyOn(performance, 'now').mockImplementation(() => now)

    scrollTarget.scrollTop = 40
    scrollTarget.dispatchEvent(new Event('scroll'))

    now = 11
    scrollTarget.scrollTop = 600
    scrollTarget.dispatchEvent(new Event('scroll'))
    await nextTick()

    expect(api.isVisible.value).toBe(false)
  })

  it('reveals itself again when the pointer returns to the bottom edge', async () => {
    const { api } = mountHarness()
    await nextTick()

    vi.advanceTimersByTime(5_000)
    await nextTick()
    expect(api.isVisible.value).toBe(false)

    Object.defineProperty(window, 'innerHeight', {
      value: 900,
      configurable: true,
    })

    window.dispatchEvent(new MouseEvent('pointermove', { clientY: 860 }))
    vi.advanceTimersByTime(16)
    await nextTick()

    expect(api.isVisible.value).toBe(true)
  })
})
