import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import ItemModal from '../ItemModal.vue'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type {
  PersistedDay,
  PersistedDestination,
} from '@/domains/trip/models/persisted'
import type { PersistedBooking } from '@/domains/booking/models/persisted'

// ── Mocks ────────────────────────────────────────────────────────────────────

const mockCreateItem = vi.fn()
const mockUpdateItem = vi.fn()
const mockDeleteItem = vi.fn()
const mockLoading = ref(false)
const mockError = ref<string | null>(null)

vi.mock('@/domains/itinerary/composables/use-item-crud', () => ({
  useItemCrud: () => ({
    createItem: mockCreateItem,
    updateItem: mockUpdateItem,
    deleteItem: mockDeleteItem,
    loading: mockLoading,
    error: mockError,
  }),
}))

const mockItemsByDayId = new Map<string, readonly PersistedItem[]>()
const mockBookingLinksByItemId = new Map<
  string,
  readonly { booking_id: string; item_id: string }[]
>()
const mockReplaceLinkedItems = vi.fn()
const mockBookings: PersistedBooking[] = []
const mockDestinations: PersistedDestination[] = []

vi.mock('@/domains/trip/stores/trip-context-store', () => ({
  useTripContextStore: () => ({
    itemsByDayId: mockItemsByDayId,
    bookingLinksByItemId: mockBookingLinksByItemId,
    destinations: mockDestinations,
  }),
}))

vi.mock('@/domains/booking/stores/booking-store', () => ({
  useBookingStore: () => ({
    bookings: mockBookings,
    getLinkedItemIds: () => [],
    replaceLinkedItems: mockReplaceLinkedItems,
  }),
}))

// ── Fixtures ──────────────────────────────────────────────────────────────────

function makeItem(overrides: Partial<PersistedItem> = {}): PersistedItem {
  return {
    id: 'item-1',
    day_id: 'day-1',
    type: 'activity',
    name: 'Visit temple',
    sort_order: 0,
    time_start: '09:00',
    time_end: '11:00',
    duration: 120,
    location: { name: 'Senso-ji' },
    cost: { amount: 500, currency: 'JPY' },
    booked: true,
    category: 'sightseeing',
    ...overrides,
  }
}

function makeDay(overrides: Partial<PersistedDay> = {}): PersistedDay {
  return {
    id: 'day-1',
    trip_id: 'trip-1',
    format_version: '1',
    date: '2026-04-01',
    day_number: 1,
    body: '',
    title: 'Tokyo',
    ...overrides,
  }
}

function makeDestination(
  overrides: Partial<PersistedDestination> = {},
): PersistedDestination {
  return {
    id: 'destination-1',
    trip_id: 'trip-1',
    name: 'Fushimi Inari',
    lat: 35.0,
    lng: 135.0,
    sort_order: 0,
    ...overrides,
  }
}

const defaultDays: readonly PersistedDay[] = [
  makeDay(),
  makeDay({ id: 'day-2', day_number: 2, title: 'Kyoto' }),
]

function mountModal(props: {
  item?: PersistedItem | null
  mode?: 'view' | 'create'
  dayId?: string | null
  days?: readonly PersistedDay[]
}) {
  return mount(ItemModal, {
    props: {
      item: props.item ?? null,
      mode: props.mode ?? 'view',
      dayId: props.dayId ?? null,
      days: props.days ?? defaultDays,
    },
    // The real window renders in the page body after a tick. keyboard-stop.spec
    // checks its role, name and focus in a browser.
    global: {
      stubs: {
        Dialog: {
          name: 'Dialog',
          emits: ['close'],
          template: '<div><slot /></div>',
        },
        DialogPanel: { template: '<div><slot /></div>' },
      },
    },
  })
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('ItemModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockLoading.value = false
    mockError.value = null
    mockItemsByDayId.clear()
    mockBookingLinksByItemId.clear()
    mockDestinations.splice(0, mockDestinations.length)
    setActivePinia(createPinia())
  })

  // 1. Card state: renders item details
  it('renders item details in card state when mode=view', () => {
    const item = makeItem()
    const wrapper = mountModal({ item, mode: 'view' })

    expect(wrapper.find('h2').text()).toBe('Visit temple')
    expect(wrapper.text()).toContain('activity')
    expect(wrapper.text()).toContain('09:00')
    expect(wrapper.text()).toContain('11:00')
    expect(wrapper.text()).toContain('500')
    expect(wrapper.text()).toContain('JPY')
  })

  it('has a 44 px close button with an icon that reaches 3:1 on the card', () => {
    const wrapper = mountModal({ item: makeItem(), mode: 'view' })

    const close = wrapper.find('button[aria-label="Close"]')
    expect(close.classes()).toEqual(
      expect.arrayContaining(['h-11', 'w-11', 'text-ink-dim']),
    )
  })

  // base.css colours headings outside a layer, so only an important utility wins.
  it('keeps the headings in the ink colour on the card', () => {
    const wrapper = mountModal({ item: makeItem(), mode: 'view' })

    for (const heading of wrapper.findAll('h2, h3')) {
      expect(heading.classes()).toContain('text-ink')
    }
  })

  // 2. Card dismiss: backdrop click emits 'close'
  it('emits close when backdrop is clicked in card state', async () => {
    const item = makeItem()
    const wrapper = mountModal({ item, mode: 'view' })

    const backdrop = wrapper.find('.absolute.inset-0.bg-scrim')
    await backdrop.trigger('click')

    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  // 3. Card dismiss via Escape
  it('emits close when Escape key is pressed in card state', async () => {
    const item = makeItem()
    const wrapper = mountModal({ item, mode: 'view' })

    // The window of Headless UI sends close for Escape.
    wrapper.findComponent({ name: 'Dialog' }).vm.$emit('close')
    await wrapper.vm.$nextTick()

    expect(wrapper.emitted('close')).toHaveLength(1)
    wrapper.unmount()
  })

  // 4. Edit button transitions to editor
  it('transitions to editor state when Edit is clicked', async () => {
    const item = makeItem()
    const wrapper = mountModal({ item, mode: 'view' })

    const editBtn = wrapper.find('button.bg-accent-primary')
    await editBtn.trigger('click')

    // Editor header should now be visible
    expect(wrapper.text()).toContain('Edit stop')
    expect(wrapper.find('input[type="text"]').exists()).toBe(true)
  })

  // 5. Editor fields pre-populated in edit mode
  it('pre-populates editor fields with item values', async () => {
    const item = makeItem()
    const wrapper = mountModal({ item, mode: 'view' })

    // Transition to editor
    await wrapper.find('button.bg-accent-primary').trigger('click')

    const nameInput = wrapper.find('input[placeholder="Name of the stop"]')
    expect((nameInput.element as HTMLInputElement).value).toBe('Visit temple')
  })

  // 6. Save disabled when form is clean
  it('disables Save button when form is not dirty', async () => {
    const item = makeItem()
    const wrapper = mountModal({ item, mode: 'view' })

    await wrapper.find('button.bg-accent-primary').trigger('click')

    const saveBtn = wrapper.find('button.bg-accent-primary')
    expect((saveBtn.element as HTMLButtonElement).disabled).toBe(true)
  })

  // 7. Save disabled when name is empty
  it('disables Save button when name is cleared', async () => {
    const item = makeItem()
    const wrapper = mountModal({ item, mode: 'view' })

    await wrapper.find('button.bg-accent-primary').trigger('click')

    const nameInput = wrapper.find('input[placeholder="Name of the stop"]')
    await nameInput.setValue('')

    const saveBtn = wrapper.find('button.bg-accent-primary')
    expect((saveBtn.element as HTMLButtonElement).disabled).toBe(true)
  })

  // 8. Save enabled after editing a field
  it('enables Save button after changing a field', async () => {
    const item = makeItem()
    const wrapper = mountModal({ item, mode: 'view' })

    await wrapper.find('button.bg-accent-primary').trigger('click')

    const nameInput = wrapper.find('input[placeholder="Name of the stop"]')
    await nameInput.setValue('Updated temple name')

    const saveBtn = wrapper.find('button.bg-accent-primary')
    expect((saveBtn.element as HTMLButtonElement).disabled).toBe(false)
  })

  // 9. Delete confirmation flow
  it('shows Cancel and Delete stop buttons after clicking Delete', async () => {
    const item = makeItem()
    const wrapper = mountModal({ item, mode: 'view' })

    const deleteBtn = wrapper.find('button.bg-accent-danger\\/10')
    await deleteBtn.trigger('click')

    expect(wrapper.text()).toContain('Cancel')
    expect(wrapper.text()).toContain('Delete stop')
  })

  it('calls deleteItem and emits close when Delete stop is clicked', async () => {
    mockDeleteItem.mockResolvedValue(undefined)
    const item = makeItem()
    const wrapper = mountModal({ item, mode: 'view' })

    await wrapper.find('button.bg-accent-danger\\/10').trigger('click')
    const confirmBtn = wrapper.find('button.bg-accent-danger')
    await confirmBtn.trigger('click')

    expect(mockDeleteItem).toHaveBeenCalledWith('item-1')
    await wrapper.vm.$nextTick()
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('recomputes sort_order when moving an item to a different day', async () => {
    mockUpdateItem.mockResolvedValue(undefined)
    mockItemsByDayId.set('day-2', [
      makeItem({ id: 'existing-1', day_id: 'day-2', sort_order: 0 }),
      makeItem({ id: 'existing-2', day_id: 'day-2', sort_order: 1 }),
    ])

    const wrapper = mountModal({ item: makeItem(), mode: 'view' })

    await wrapper.find('button.bg-accent-primary').trigger('click')
    await wrapper.find('select').setValue('day-2')
    await wrapper
      .find('input[placeholder="Name of the stop"]')
      .setValue('Visit temple moved')
    await wrapper.find('button.bg-accent-primary').trigger('click')

    expect(mockUpdateItem).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'item-1',
        day_id: 'day-2',
        sort_order: 2,
      }),
    )
  })

  // 10. Cancel delete returns to normal buttons
  it('returns to normal card buttons when Cancel delete is clicked', async () => {
    const item = makeItem()
    const wrapper = mountModal({ item, mode: 'view' })

    await wrapper.find('button.bg-accent-danger\\/10').trigger('click')
    expect(wrapper.text()).toContain('Delete stop')

    const cancelBtn = wrapper.find('button.text-ink')
    await cancelBtn.trigger('click')

    expect(wrapper.text()).not.toContain('Delete stop')
    expect(wrapper.find('button.bg-accent-danger\\/10').exists()).toBe(true)
  })

  // 11. Discard confirmation appears when closing dirty editor
  it('shows discard confirmation when closing dirty editor', async () => {
    const item = makeItem()
    const wrapper = mountModal({ item, mode: 'view' })

    await wrapper.find('button.bg-accent-primary').trigger('click')

    const nameInput = wrapper.find('input[placeholder="Name of the stop"]')
    await nameInput.setValue('Changed name')

    const backBtn = wrapper.find('button:first-child')
    await backBtn.trigger('click')

    expect(wrapper.text()).toContain('Leave without saving?')
  })

  // 12. Confirm discard closes without saving
  it('closes editor without calling save when Discard is confirmed', async () => {
    const item = makeItem()
    const wrapper = mountModal({ item, mode: 'view' })

    await wrapper.find('button.bg-accent-primary').trigger('click')
    await wrapper
      .find('input[placeholder="Name of the stop"]')
      .setValue('Changed')
    await wrapper.find('button:first-child').trigger('click')

    // Click Discard button (amber)
    const discardBtn = wrapper.find('button.bg-accent-danger')
    await discardBtn.trigger('click')

    expect(mockUpdateItem).not.toHaveBeenCalled()
    // Should return to card state
    expect(wrapper.text()).toContain('Visit temple')
    expect(wrapper.find('h2').exists()).toBe(true)
  })

  // 13. Cancel discard stays in editor
  it('stays in editor when discard is cancelled', async () => {
    const item = makeItem()
    const wrapper = mountModal({ item, mode: 'view' })

    await wrapper.find('button.bg-accent-primary').trigger('click')
    await wrapper
      .find('input[placeholder="Name of the stop"]')
      .setValue('Changed')
    await wrapper.find('button:first-child').trigger('click')

    expect(wrapper.text()).toContain('Leave without saving?')

    const cancelBtn = wrapper.find('button.text-ink')
    await cancelBtn.trigger('click')

    expect(wrapper.text()).not.toContain('Leave without saving?')
    expect(wrapper.text()).toContain('Edit stop')
  })

  // 14. Create mode: opens directly in editor, day selector empty
  it('opens in editor state for create mode with no dayId', () => {
    const wrapper = mountModal({ item: null, mode: 'create', dayId: null })

    expect(wrapper.text()).toContain('New stop')
    const select = wrapper.find('select')
    expect((select.element as HTMLSelectElement).value).toBe('')
  })

  // 15. Create mode with dayId: day is pre-filled
  it('pre-fills day selector when dayId is provided in create mode', () => {
    const wrapper = mountModal({ item: null, mode: 'create', dayId: 'day-2' })

    expect(wrapper.text()).toContain('New stop')
    const select = wrapper.find('select')
    expect((select.element as HTMLSelectElement).value).toBe('day-2')
  })

  it('renders destination options and prefills the location field from selection', async () => {
    mockDestinations.push(
      makeDestination(),
      makeDestination({
        id: 'destination-2',
        name: 'Tokyo Tower',
        sort_order: 1,
      }),
    )
    const wrapper = mountModal({ item: null, mode: 'create', dayId: 'day-1' })

    const picker = wrapper.get('[data-testid="destination-picker"]')
    const optionLabels = picker.findAll('option').map((option) => option.text())

    expect(optionLabels).toEqual([
      'No destination',
      'Fushimi Inari',
      'Tokyo Tower',
    ])

    await picker.setValue('destination-2')

    const locationInput = wrapper.get('[data-testid="location-input"]')
    expect((locationInput.element as HTMLInputElement).value).toBe(
      'Tokyo Tower',
    )
  })

  it('does not wipe a manual location when the picker is cleared', async () => {
    mockDestinations.push(makeDestination())
    const wrapper = mountModal({ item: null, mode: 'create', dayId: 'day-1' })

    const picker = wrapper.get('[data-testid="destination-picker"]')
    const locationInput = wrapper.get('[data-testid="location-input"]')

    await picker.setValue('destination-1')
    await locationInput.setValue('Custom coffee stop')
    await picker.setValue('')

    expect((locationInput.element as HTMLInputElement).value).toBe(
      'Custom coffee stop',
    )
  })

  // 16. Delete failure: resets confirmation, shows error, does not emit close
  it('resets delete confirmation and shows error on delete failure', async () => {
    mockDeleteItem.mockRejectedValue(new Error('DB write failed'))
    const item = makeItem()
    const wrapper = mountModal({ item, mode: 'view' })

    // Enter delete confirmation
    await wrapper.find('button.bg-accent-danger\\/10').trigger('click')
    expect(wrapper.text()).toContain('Delete stop')

    // Set error ref as the composable would
    mockError.value = 'Failed to delete item'

    // Click Delete stop
    const confirmBtn = wrapper.find('button.bg-accent-danger')
    await confirmBtn.trigger('click')
    await wrapper.vm.$nextTick()

    // Confirmation UI should be reset
    expect(wrapper.text()).not.toContain('Delete stop')
    // Error should be visible
    expect(wrapper.text()).toContain('Failed to delete item')
    // Should NOT have emitted close
    expect(wrapper.emitted('close')).toBeUndefined()
  })

  // 17. Save failure: stays in editor, shows error, does not emit close
  it('stays in editor and shows error on save failure', async () => {
    mockUpdateItem.mockRejectedValue(new Error('DB write failed'))
    const item = makeItem()
    const wrapper = mountModal({ item, mode: 'view' })

    // Transition to editor
    await wrapper.find('button.bg-accent-primary').trigger('click')

    // Make a change so save is enabled
    await wrapper
      .find('input[placeholder="Name of the stop"]')
      .setValue('Updated name')

    // Set error ref as the composable would
    mockError.value = 'Failed to update item'

    // Click Save
    const saveBtn = wrapper.find('button.bg-accent-primary')
    await saveBtn.trigger('click')
    await wrapper.vm.$nextTick()

    // Should still be in editor
    expect(wrapper.text()).toContain('Edit stop')
    // Error should be visible
    expect(wrapper.text()).toContain('Failed to update item')
    // Should NOT have emitted close
    expect(wrapper.emitted('close')).toBeUndefined()
  })

  // 18. Error dismissal clears the error banner
  it('clears error banner when Dismiss is clicked', async () => {
    mockUpdateItem.mockRejectedValue(new Error('DB write failed'))
    const item = makeItem()
    const wrapper = mountModal({ item, mode: 'view' })

    // Transition to editor
    await wrapper.find('button.bg-accent-primary').trigger('click')
    await wrapper
      .find('input[placeholder="Name of the stop"]')
      .setValue('Updated name')

    // Set error and trigger save failure
    mockError.value = 'Failed to update item'
    await wrapper.find('button.bg-accent-primary').trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.text()).toContain('Failed to update item')

    // Click Dismiss
    const dismissBtn = wrapper.find('button.text-accent-danger')
    await dismissBtn.trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.text()).not.toContain('Failed to update item')
  })
})
