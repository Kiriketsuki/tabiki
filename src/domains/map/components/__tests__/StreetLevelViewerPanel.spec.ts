/**
 * StreetLevelViewerPanel — Mapillary token warning tests.
 *
 * When the Mapillary access token is empty (or whitespace-only),
 * the panel shows a warning banner directing the user to Settings.
 */

import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import StreetLevelViewerPanel from '../StreetLevelViewerPanel.vue'

// Mock the composable to avoid document-level side effects in tests
vi.mock('@/domains/map/composables/use-dismissible-overlay', () => ({
  useDismissibleOverlay: vi.fn(),
}))

function mountPanel(props: Record<string, unknown> = {}) {
  return mount(StreetLevelViewerPanel, {
    props: {
      visible: true,
      selection: null,
      status: 'idle' as const,
      online: true,
      error: null,
      mapillaryToken: '',
      ...props,
    },
  })
}

describe('StreetLevelViewerPanel – Mapillary token warning', () => {
  it('shows token warning when mapillaryToken is empty', () => {
    const wrapper = mountPanel({ mapillaryToken: '' })

    const warning = wrapper.find('[data-testid="street-level-token-warning"]')
    expect(warning.exists()).toBe(true)
    expect(warning.text()).toContain("Street-level photos aren't available yet")
  })

  it('hides token warning when mapillaryToken is set', () => {
    const wrapper = mountPanel({ mapillaryToken: 'abc123' })

    const warning = wrapper.find('[data-testid="street-level-token-warning"]')
    expect(warning.exists()).toBe(false)
  })

  it('shows token warning when mapillaryToken is whitespace only', () => {
    const wrapper = mountPanel({ mapillaryToken: '   ' })

    const warning = wrapper.find('[data-testid="street-level-token-warning"]')
    expect(warning.exists()).toBe(true)
  })

  it('warning contains settings link', () => {
    const wrapper = mountPanel({ mapillaryToken: '' })

    const link = wrapper.find(
      '[data-testid="street-level-token-warning"] a[href="/settings"]',
    )
    expect(link.exists()).toBe(true)
  })
})
