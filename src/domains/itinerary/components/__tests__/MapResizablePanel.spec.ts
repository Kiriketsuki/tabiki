import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import MapResizablePanel from '@/domains/itinerary/components/MapResizablePanel.vue'

const STORAGE_KEY = 'trkip:preferences'
const MAP_STRIP_COLLAPSED_HEIGHT = 12

const storageMap = new Map<string, string>()
const mockLocalStorage = {
  getItem: vi.fn((key: string) => storageMap.get(key) ?? null),
  setItem: vi.fn((key: string, value: string) => storageMap.set(key, value)),
}

class ResizeObserverMock {
  observe = vi.fn()
  disconnect = vi.fn()
}

Object.defineProperty(window, 'localStorage', { value: mockLocalStorage })
Object.defineProperty(window, 'ResizeObserver', {
  writable: true,
  value: ResizeObserverMock,
})

async function mountPanel() {
  const host = document.createElement('div')
  Object.defineProperty(window, 'innerHeight', {
    configurable: true,
    value: 480,
  })
  Object.defineProperty(host, 'clientHeight', {
    configurable: true,
    value: 480,
  })
  document.body.appendChild(host)

  const wrapper = mount(MapResizablePanel, {
    attachTo: host,
  })

  await nextTick()

  return { wrapper, host }
}

async function mountPanelWithSlot() {
  const host = document.createElement('div')
  Object.defineProperty(window, 'innerHeight', {
    configurable: true,
    value: 480,
  })
  Object.defineProperty(host, 'clientHeight', {
    configurable: true,
    value: 480,
  })
  document.body.appendChild(host)

  const wrapper = mount(MapResizablePanel, {
    attachTo: host,
    slots: {
      default: '<div data-testid="map-surface">Map surface</div>',
    },
  })

  await nextTick()

  return { wrapper, host }
}

describe('MapResizablePanel', () => {
  beforeEach(() => {
    storageMap.clear()
    mockLocalStorage.getItem.mockClear()
    mockLocalStorage.setItem.mockClear()
    setActivePinia(createPinia())
  })

  it('renders using the persisted map strip height', async () => {
    storageMap.set(
      STORAGE_KEY,
      JSON.stringify({
        tripCardStyle: 'compact',
        tripViewMode: 'list',
        listViewportMode: 'highlight',
        mapStripHeight: 320,
      }),
    )

    const { wrapper } = await mountPanel()

    expect(wrapper.attributes('style')).toContain('height: 320px;')
    expect(wrapper.attributes('data-state')).toBe('partial')
  })

  it('can collapse and expand to fullscreen via header controls', async () => {
    const { wrapper } = await mountPanel()

    await wrapper.get('[data-map-action="fullscreen"]').trigger('click')

    expect(wrapper.attributes('data-state')).toBe('fullscreen')
    expect(wrapper.attributes('style')).toContain('height: 480px;')

    await wrapper.get('[data-map-action="collapse"]').trigger('click')

    expect(wrapper.attributes('data-state')).toBe('collapsed')
    expect(wrapper.attributes('style')).toContain(
      `height: ${MAP_STRIP_COLLAPSED_HEIGHT}px;`,
    )
    expect(storageMap.get(STORAGE_KEY)).toContain(
      `"mapStripHeight":${MAP_STRIP_COLLAPSED_HEIGHT}`,
    )
  })

  it('shows the Epic 3 placeholder copy while expanded', async () => {
    const { wrapper } = await mountPanel()

    expect(wrapper.text()).toContain('Map coming in Epic 3')
    expect(wrapper.text()).toContain('Spatial context placeholder')
  })

  it('renders a provided map slot without losing the panel chrome', async () => {
    const { wrapper } = await mountPanelWithSlot()

    expect(wrapper.text()).toContain('Interactive Map')
    expect(wrapper.text()).toContain('Spatial trip view')
    expect(wrapper.get('[data-testid="map-surface"]').text()).toBe(
      'Map surface',
    )
  })
})
