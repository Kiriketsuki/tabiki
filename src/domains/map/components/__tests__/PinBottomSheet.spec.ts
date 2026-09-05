import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import PinBottomSheet from '../PinBottomSheet.vue'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PinView } from '@/domains/map/stores/use-pin-store'

interface PinBottomSheetProps {
  readonly visible: boolean
  readonly item: PersistedItem | null
  readonly day: PersistedDay | null
  readonly pinView?: PinView | null
  readonly days?: readonly PersistedDay[]
  readonly activeDayId?: string | null
  readonly isOnline?: boolean
  readonly promoting?: boolean
}

const baseItem: PersistedItem = {
  id: 'i1',
  day_id: 'd1',
  type: 'activity',
  name: 'Test Item',
  sort_order: 0,
}

function mountSheet(props: Partial<PinBottomSheetProps> = {}) {
  return mount(PinBottomSheet, {
    attachTo: document.body,
    props: {
      visible: false,
      item: baseItem,
      day: null,
      ...props,
    },
  })
}

describe('PinBottomSheet focus management', () => {
  it('focuses the dialog root when opened', async () => {
    const wrapper = mountSheet()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await wrapper.setProps({ visible: true } as any)
    await nextTick()
    await nextTick()
    const sheet = wrapper.find('[data-testid="pin-bottom-sheet"]')
      .element as HTMLElement
    expect(document.activeElement).toBe(sheet)
    wrapper.unmount()
  })

  it('restores focus to the previously focused element when closed', async () => {
    const trigger = document.createElement('button')
    trigger.textContent = 'open'
    document.body.appendChild(trigger)
    trigger.focus()
    expect(document.activeElement).toBe(trigger)

    const wrapper = mountSheet()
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
    const wrapper = mountSheet({ visible: true })
    const sheet = wrapper.find('[data-testid="pin-bottom-sheet"]')
    expect(sheet.attributes('role')).toBe('dialog')
    expect(sheet.attributes('aria-modal')).toBeUndefined()
    wrapper.unmount()
  })
})
