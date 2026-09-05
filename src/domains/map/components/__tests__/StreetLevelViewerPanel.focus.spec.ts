import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import StreetLevelViewerPanel from '../StreetLevelViewerPanel.vue'
import type {
  StreetLevelSelection,
  StreetLevelStatus,
} from '@/domains/map/composables/use-streetlevel-layer'

interface StreetLevelViewerPanelProps {
  readonly visible: boolean
  readonly selection: StreetLevelSelection | null
  readonly status?: StreetLevelStatus
  readonly online?: boolean
  readonly error?: string | null
  readonly mapillaryToken?: string
}

const selection: StreetLevelSelection = {
  point: {
    id: 'pt1',
    image_key: 'abc',
    lat: 0,
    lng: 0,
    viewer_url: 'https://example.com/v',
    captured_at: null,
    thumbnail_url: null,
    sequence_id: null,
  },
  clicked_at: '2026-04-15T00:00:00.000Z',
  source: 'mapillary',
}

function mountPanel(props: Partial<StreetLevelViewerPanelProps> = {}) {
  return mount(StreetLevelViewerPanel, {
    attachTo: document.body,
    props: {
      visible: false,
      selection,
      status: 'idle' as const,
      online: true,
      error: null,
      mapillaryToken: 'x',
      ...props,
    },
  })
}

describe('StreetLevelViewerPanel focus management', () => {
  it('focuses the panel when opened', async () => {
    const wrapper = mountPanel()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await wrapper.setProps({ visible: true } as any)
    await nextTick()
    await nextTick()
    const panel = wrapper.find('[data-testid="street-level-viewer-panel"]')
      .element as HTMLElement
    expect(document.activeElement).toBe(panel)
    wrapper.unmount()
  })

  it('restores focus to the previously focused element on close', async () => {
    const trigger = document.createElement('button')
    document.body.appendChild(trigger)
    trigger.focus()

    const wrapper = mountPanel()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await wrapper.setProps({ visible: true } as any)
    await nextTick()
    await nextTick()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await wrapper.setProps({ visible: false } as any)
    await nextTick()

    expect(document.activeElement).toBe(trigger)
    trigger.remove()
    wrapper.unmount()
  })

  it('does not declare aria-modal without a real focus trap', () => {
    const wrapper = mountPanel({ visible: true })
    const panel = wrapper.find('[data-testid="street-level-viewer-panel"]')
    expect(panel.attributes('role')).toBe('dialog')
    expect(panel.attributes('aria-modal')).toBeUndefined()
    wrapper.unmount()
  })
})
