import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  flushPromises,
  mount,
  RouterLinkStub,
  type DOMWrapper,
} from '@vue/test-utils'
import { ref } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import ItemModal from '../ItemModal.vue'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type {
  PersistedDay,
  PersistedDestination,
} from '@/domains/trip/models/persisted'
import type {
  PersistedBooking,
  PersistedBookingAttachment,
} from '@/domains/booking/models/persisted'
import { pressWhenReady } from '@test/helpers/ready-button'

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
const mockFiles: PersistedBookingAttachment[] = []
const mockDestinations: PersistedDestination[] = []

vi.mock('@/domains/trip/stores/trip-context-store', () => ({
  useTripContextStore: () => ({
    itemsByDayId: mockItemsByDayId,
    bookingLinksByItemId: mockBookingLinksByItemId,
    destinations: mockDestinations,
    trip: { slug: 'portugal-sample' },
  }),
}))

vi.mock('@/domains/booking/stores/booking-store', () => ({
  useBookingStore: () => ({
    bookings: mockBookings,
    getLinkedItemIds: () => [],
    getAttachments: (id: string) =>
      mockFiles.filter((file) => file.booking_id === id),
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

function makeBooking(
  overrides: Partial<PersistedBooking> = {},
): PersistedBooking {
  return {
    id: 'booking-1',
    trip_id: 'trip-1',
    type: 'flight',
    status: 'confirmed',
    name: 'Flight to Lisbon',
    confirmation_code: 'EXAMPLE1',
    details: {
      airline: 'Example Air',
      flight_number: 'EX101',
      departure_time: '2027-05-10T06:00',
      arrival_time: '2027-05-10T09:10',
    },
    created_at: '',
    updated_at: '',
    ...overrides,
  }
}

type Part = Pick<DOMWrapper<Element>, 'findAll'>
const button = (part: Part, name: string) => {
  const found = part.findAll('button').find((one) => one.text() === name)
  if (!found) throw new Error(`There is no button ${name}`)
  return found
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
        RouterLink: RouterLinkStub,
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
    mockBookings.splice(0, mockBookings.length)
    mockFiles.splice(0, mockFiles.length)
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

  it('starts with the name, the day, the time and the way to the map', () => {
    const wrapper = mountModal({ item: makeItem(), mode: 'view' })
    const text = wrapper.text()
    const order = ['Day 1 · Wed 1 Apr', 'Visit temple', '09:00', 'Senso-ji']
    const places = [
      ...order,
      'Open in Maps',
      'Bookings',
      'activity, sightseeing',
    ].map((part) => text.indexOf(part))
    expect(places).not.toContain(-1)
    expect(places).toEqual([...places].sort((x, y) => x - y))
  })

  it('shows a linked booking as a ticket with its code', async () => {
    mockBookings.push(
      makeBooking(),
      makeBooking({ id: 'other', name: 'Museum' }),
    )
    mockBookingLinksByItemId.set('item-1', [
      { booking_id: 'booking-1', item_id: 'item-1' },
    ])
    const wrapper = mountModal({ item: makeItem(), mode: 'view' })
    const ticket = wrapper.get('.paper-ticket')
    expect(ticket.text()).toContain('Flight to Lisbon')
    expect(ticket.text()).toContain('Confirmed')
    expect(ticket.get('code').text()).toBe('EXAMPLE1')

    // The other bookings wait behind their heading.
    const others = wrapper.get('details')
    expect(others.attributes('open')).toBeUndefined()
    expect(others.get('summary').text()).toBe('Other bookings')
    await button(others, 'Add').trigger('click')
    expect(mockReplaceLinkedItems).toHaveBeenCalledWith('other', ['item-1'])
  })

  it.each([
    ['nothing without a file', [], undefined],
    ['nothing for a file that Tabiki cannot show', ['mail.eml'], undefined],
    ['one ticket', ['ticket.pdf', 'mail.eml'], 'Open the ticket'],
    [
      'the way to the booking for two tickets',
      ['ticket.pdf', 'seat.pdf'],
      'Open the tickets (2)',
    ],
  ])('shows %s beside the code', (_name, filenames, words) => {
    mockBookings.push(makeBooking())
    mockBookingLinksByItemId.set('item-1', [
      { booking_id: 'booking-1', item_id: 'item-1' },
    ])
    mockFiles.push(
      ...filenames.map((filename) => ({
        id: filename,
        booking_id: 'booking-1',
        kind: 'document' as const,
        filename,
        mime_type: 'application/octet-stream',
        file_path: filename,
        size_bytes: 1,
        created_at: '',
      })),
    )
    const wrapper = mountModal({ item: makeItem(), mode: 'view' })
    const file = wrapper.find('.paper-ticket .leaf__file')
    expect(file.exists() ? file.text() : undefined).toBe(words)
    if (filenames.length === 2 && words?.includes('tickets'))
      expect(wrapper.getComponent(RouterLinkStub).props('to')).toEqual({
        name: 'booking-detail',
        params: { slug: 'portugal-sample', bookingId: 'booking-1' },
        query: { from: 'plan', stop: 'item-1' },
      })
  })

  it('says one thing about the booking of a stop', () => {
    const open = (booked: boolean) =>
      mountModal({ item: makeItem({ booked }), mode: 'view' })

    const booked = open(true)
    const link = booked.getComponent(RouterLinkStub)
    expect(link.text()).toBe('Add the code or the ticket')
    expect(booked.text().match(/Booked/g)).toHaveLength(1)
    expect(booked.text()).toContain('Booked. No code or ticket saved.')
    expect(link.props('to')).toEqual({
      name: 'booking-detail',
      params: { slug: 'portugal-sample', bookingId: 'new' },
      query: { from: 'plan', stop: 'item-1' },
    })
    expect(booked.text()).not.toContain('No bookings yet')

    const free = open(false)
    expect(free.text()).toContain('No bookings yet.')
    expect(free.text()).not.toContain('Not booked')

    mockBookings.push(makeBooking())
    mockBookingLinksByItemId.set('item-1', [
      { booking_id: 'booking-1', item_id: 'item-1' },
    ])
    const ticket = open(true).text()
    expect(ticket).toContain('Confirmed')
    expect(ticket).not.toContain('Booked')
  })

  it('says how long a stop takes in hours and minutes', () => {
    const text = mountModal({
      item: makeItem({ duration: 150 }),
      mode: 'view',
    }).text()
    expect(text).toContain('2 h 30 min')
    expect(text).not.toContain('150')
  })

  it('says nothing about a price of zero', () => {
    const item = makeItem({ cost: { amount: 0, currency: 'EUR' } })
    expect(mountModal({ item, mode: 'view' }).text()).not.toContain('Price')
  })

  it.each([
    { notes: ['East door', 'Upstairs'], text: 'East door\nUpstairs' },
    { notes: 7, text: '7' },
  ])('shows the note "$text" from a trip file', ({ notes, text }) => {
    const item = makeItem({ notes: notes as unknown as string })
    const view = mountModal({ item, mode: 'view' })
    expect(view.get('.paper-note').text()).toBe(text)
  })

  it('pastes the note on tape, and only when there is one', () => {
    const withNote = mountModal({
      item: makeItem({ notes: 'Leave the bags' }),
      mode: 'view',
    })
    expect(withNote.get('.paper-note').text()).toBe('Leave the bags')
    const without = mountModal({ item: makeItem(), mode: 'view' })
    expect(without.find('.paper-note').exists()).toBe(false)
  })

  it('emits close when backdrop is clicked in card state', async () => {
    const item = makeItem()
    const wrapper = mountModal({ item, mode: 'view' })

    const backdrop = wrapper.find('.stop-window__backdrop')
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

    const editBtn = button(wrapper, 'Edit')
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
    await button(wrapper, 'Edit').trigger('click')

    const nameInput = wrapper.find('input[placeholder="Name of the stop"]')
    expect((nameInput.element as HTMLInputElement).value).toBe('Visit temple')
  })

  // 6. Save disabled when form is clean
  it('disables Save button when form is not dirty', async () => {
    const item = makeItem()
    const wrapper = mountModal({ item, mode: 'view' })

    await button(wrapper, 'Edit').trigger('click')

    const saveBtn = button(wrapper, 'Save')
    expect((saveBtn.element as HTMLButtonElement).disabled).toBe(true)
  })

  // 7. A fault shows only after a try to save
  it('says what is wrong after a try to save, and not before', async () => {
    const wrapper = mountModal({ mode: 'create', dayId: defaultDays[0].id })
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)

    await button(wrapper, 'Save').trigger('click')
    expect(wrapper.get('[role="alert"]').text()).toBe('Give the stop a name.')
    expect(mockCreateItem).not.toHaveBeenCalled()

    await wrapper.get('#stop-name').setValue('Fushimi Inari')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it.each([
    ['nothing rare', {}, false],
    ['a note', { notes: 'Bring water' }, true],
    ['a price', { cost: { amount: 500, currency: 'JPY' } }, true],
    [
      'the length between its times',
      { time_start: '09:00', time_end: '10:00', duration: 60 },
      false,
    ],
    [
      'a length of its own',
      { time_start: '09:00', time_end: '10:00', duration: 45 },
      true,
    ],
  ])(
    'opens "More" only when it holds a value: %s',
    async (_name, own, isOpen) => {
      const plain = {
        category: undefined,
        notes: undefined,
        cost: undefined,
        booked: false,
        duration: undefined,
        time_start: undefined,
        time_end: undefined,
      }
      const wrapper = mountModal({ item: makeItem({ ...plain, ...own }) })
      await button(wrapper, 'Edit').trigger('click')
      expect(wrapper.get('details').element.open).toBe(isOpen)
    },
  )

  // 8. Save enabled after editing a field
  it('enables Save button after changing a field', async () => {
    const item = makeItem()
    const wrapper = mountModal({ item, mode: 'view' })

    await button(wrapper, 'Edit').trigger('click')

    const nameInput = wrapper.find('input[placeholder="Name of the stop"]')
    await nameInput.setValue('Updated temple name')

    const saveBtn = button(wrapper, 'Save')
    expect((saveBtn.element as HTMLButtonElement).disabled).toBe(false)
  })

  it('takes times on a clock of 24 hours, and How long follows', async () => {
    mockUpdateItem.mockResolvedValue(undefined)
    const wrapper = mountModal({ item: makeItem(), mode: 'view' })
    await button(wrapper, 'Edit').trigger('click')

    await wrapper.get('#stop-start').setValue('1330')
    await wrapper.get('#stop-end').setValue('17.45')
    await button(wrapper, 'Save').trigger('click')

    expect(mockUpdateItem).toHaveBeenCalledWith({
      id: 'item-1',
      time_start: '13:30',
      time_end: '17:45',
      duration: 255,
    })
  })

  it('does not save while a time is unreadable', async () => {
    const wrapper = mountModal({ item: makeItem(), mode: 'view' })
    await button(wrapper, 'Edit').trigger('click')

    await wrapper
      .find('input[placeholder="Name of the stop"]')
      .setValue('Updated temple name')
    await wrapper.get('#stop-start').setValue('25:00')
    await button(wrapper, 'Save').trigger('click')

    expect(mockUpdateItem).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Write it like 23:50.')
  })

  // 9. Delete confirmation flow
  it('asks before it deletes, with the safe answer first', async () => {
    const item = makeItem()
    const wrapper = mountModal({ item, mode: 'view' })

    const deleteBtn = button(wrapper, 'Delete')
    await deleteBtn.trigger('click')

    expect(wrapper.text()).toMatch(
      /Delete this stop\?.*You cannot undo this\..*Keep stop.*Delete stop/,
    )
  })

  it('calls deleteItem and emits close when Delete stop is clicked', async () => {
    mockDeleteItem.mockResolvedValue(undefined)
    const item = makeItem()
    const wrapper = mountModal({ item, mode: 'view' })

    await button(wrapper, 'Delete').trigger('click')
    await pressWhenReady(() => button(wrapper, 'Delete stop'))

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

    await button(wrapper, 'Edit').trigger('click')
    await wrapper.find('select').setValue('day-2')
    await wrapper
      .find('input[placeholder="Name of the stop"]')
      .setValue('Visit temple moved')
    await button(wrapper, 'Save').trigger('click')

    expect(mockUpdateItem).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'item-1',
        day_id: 'day-2',
        sort_order: 2,
      }),
    )
  })

  it('closes only the question when the person goes back', async () => {
    const wrapper = mountModal({ item: makeItem(), mode: 'view' })
    await button(wrapper, 'Delete').trigger('click')
    wrapper.getComponent({ name: 'StopLeaf' }).vm.$emit('close')
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).not.toContain('Delete this stop?')
    expect(wrapper.emitted('close')).toBeUndefined()
  })

  // 10. Cancel delete returns to normal buttons
  it('returns to normal card buttons when Cancel delete is clicked', async () => {
    const item = makeItem()
    const wrapper = mountModal({ item, mode: 'view' })

    await button(wrapper, 'Delete').trigger('click')
    expect(wrapper.text()).toContain('Delete stop')

    const cancelBtn = button(wrapper, 'Keep stop')
    await cancelBtn.trigger('click')

    expect(wrapper.text()).not.toContain('Delete stop')
    expect(wrapper.text()).toContain('Delete')
  })

  // 11. Discard confirmation appears when closing dirty editor
  it('shows discard confirmation when closing dirty editor', async () => {
    const item = makeItem()
    const wrapper = mountModal({ item, mode: 'view' })

    await button(wrapper, 'Edit').trigger('click')

    const nameInput = wrapper.find('input[placeholder="Name of the stop"]')
    await nameInput.setValue('Changed name')

    const backBtn = button(wrapper, 'Cancel')
    await backBtn.trigger('click')

    expect(wrapper.text()).toContain('Leave without saving?')
  })

  it('closes only the question when the person goes back again', async () => {
    const wrapper = mountModal({ item: makeItem(), mode: 'view' })
    await button(wrapper, 'Edit').trigger('click')
    const name = () =>
      wrapper.find<HTMLInputElement>('input[placeholder="Name of the stop"]')
    await name().setValue('Changed name')
    await button(wrapper, 'Cancel').trigger('click')
    await button(wrapper, 'Cancel').trigger('click')
    expect(wrapper.text()).not.toContain('Leave without saving?')
    expect(name().element.value).toBe('Changed name')
  })

  it('takes the question away when the person saves, also if it fails', async () => {
    mockUpdateItem.mockRejectedValueOnce(new Error('disk full'))
    const wrapper = mountModal({ item: makeItem(), mode: 'view' })
    await button(wrapper, 'Edit').trigger('click')
    await wrapper
      .find('input[placeholder="Name of the stop"]')
      .setValue('Changed name')
    await button(wrapper, 'Cancel').trigger('click')
    expect(wrapper.text()).toContain('Leave without saving?')

    await button(wrapper, 'Save').trigger('click')
    await flushPromises()
    expect(wrapper.emitted('close')).toBeUndefined()
    expect(wrapper.text()).not.toContain('Leave without saving?')
  })

  it('asks when only a time is half typed', async () => {
    const wrapper = mountModal({ item: makeItem(), mode: 'view' })
    await button(wrapper, 'Edit').trigger('click')
    await wrapper.find('[data-time-field]').setValue('7:')
    await button(wrapper, 'Cancel').trigger('click')
    expect(wrapper.text()).toContain('Leave without saving?')
  })

  // 12. Confirm discard closes without saving
  it('closes editor without calling save when Discard is confirmed', async () => {
    const item = makeItem()
    const wrapper = mountModal({ item, mode: 'view' })

    await button(wrapper, 'Edit').trigger('click')
    await wrapper
      .find('input[placeholder="Name of the stop"]')
      .setValue('Changed')
    await button(wrapper, 'Cancel').trigger('click')

    await pressWhenReady(() => button(wrapper, 'Leave'))

    expect(mockUpdateItem).not.toHaveBeenCalled()
    // Should return to card state
    expect(wrapper.text()).toContain('Visit temple')
    expect(wrapper.find('h2').exists()).toBe(true)
  })

  // 13. Cancel discard stays in editor
  it('stays in editor when discard is cancelled', async () => {
    const item = makeItem()
    const wrapper = mountModal({ item, mode: 'view' })

    await button(wrapper, 'Edit').trigger('click')
    await wrapper
      .find('input[placeholder="Name of the stop"]')
      .setValue('Changed')
    await button(wrapper, 'Cancel').trigger('click')

    expect(wrapper.text()).toContain('Leave without saving?')

    const cancelBtn = button(wrapper, 'Keep writing')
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
    await button(wrapper, 'Delete').trigger('click')
    expect(wrapper.text()).toContain('Delete stop')

    // Set error ref as the composable would
    mockError.value = 'Failed to delete item'

    // Click Delete stop
    await pressWhenReady(() => button(wrapper, 'Delete stop'))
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
    await button(wrapper, 'Edit').trigger('click')

    // Make a change so save is enabled
    await wrapper
      .find('input[placeholder="Name of the stop"]')
      .setValue('Updated name')

    // Set error ref as the composable would
    mockError.value = 'Failed to update item'

    // Click Save
    const saveBtn = button(wrapper, 'Save')
    await saveBtn.trigger('click')
    await wrapper.vm.$nextTick()

    // Should still be in editor
    expect(wrapper.text()).toContain('Edit stop')
    // One alert stays in place while the person corrects the stop.
    const alert = wrapper.get('[role="alert"]')
    expect(wrapper.findAll('[role="alert"]')).toHaveLength(1)
    expect(alert.text()).toContain('Failed to update item')
    await wrapper.get('#stop-name').setValue('Updated name again')
    expect(wrapper.get('[role="alert"]').element).toBe(alert.element)
    // Should NOT have emitted close
    expect(wrapper.emitted('close')).toBeUndefined()
  })

  // 18. Error dismissal clears the error banner
  it('clears error banner when Dismiss is clicked', async () => {
    mockUpdateItem.mockRejectedValue(new Error('DB write failed'))
    const item = makeItem()
    const wrapper = mountModal({ item, mode: 'view' })

    // Transition to editor
    await button(wrapper, 'Edit').trigger('click')
    await wrapper
      .find('input[placeholder="Name of the stop"]')
      .setValue('Updated name')

    // Set error and trigger save failure
    mockError.value = 'Failed to update item'
    await button(wrapper, 'Save').trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.text()).toContain('Failed to update item')

    // Click Dismiss
    const dismissBtn = button(wrapper, 'Close')
    await dismissBtn.trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.text()).not.toContain('Failed to update item')
  })
})
