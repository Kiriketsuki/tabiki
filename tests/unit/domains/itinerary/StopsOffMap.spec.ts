import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import StopsOffMap from '@/domains/itinerary/components/StopsOffMap.vue'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedDay } from '@/domains/trip/models/persisted'

const updateItem = vi.fn()
const error = ref<string | null>(null)
vi.mock('@/domains/itinerary/composables/use-item-crud', () => ({
  useItemCrud: () => ({ updateItem, error }),
}))
vi.mock('@/domains/trip/stores/trip-context-store', () => ({
  useTripContextStore: () => ({
    trip: { slug: 'trip' },
    items: [],
    destinations: [{ lat: 38.7, lng: -9.1 }],
  }),
}))
const PLACE = { lat: 38.77, lng: -9.13 }
vi.mock('@/domains/map/components/PlaceOnMap.vue', () => ({
  __esModule: true,
  default: defineComponent({
    name: 'PlaceOnMap',
    props: {
      name: { type: String, required: true },
      slug: { type: String, required: true },
      around: { type: Array, required: true },
    },
    emits: ['take', 'back'],
    setup: () => () => h('div', { 'data-map': '' }),
  }),
}))

const stop = (id: string, more: Partial<PersistedItem> = {}): PersistedItem =>
  ({
    id,
    day_id: 'day',
    type: 'activity',
    name: `Stop ${id}`,
    sort_order: 0,
    ...more,
  }) as PersistedItem
const DAYS = [
  { id: 'day', day_number: 1, date: '2027-05-10' },
] as PersistedDay[]

const show = (items: readonly PersistedItem[]) =>
  mount(StopsOffMap, {
    props: { days: DAYS, itemsByDayId: new Map([['day', items]]) },
    attachTo: document.body,
  })
const rows = () => [...document.querySelectorAll('.paper-row')]
const map = (wrapper: ReturnType<typeof show>) =>
  wrapper.findComponent({ name: 'PlaceOnMap' })
const openMap = async (wrapper: ReturnType<typeof show>) => {
  await wrapper.get('button').trigger('click')
  await flushPromises()
}

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  setActivePinia(createPinia())
  updateItem.mockReset().mockResolvedValue(undefined)
  error.value = null
  document.body.innerHTML = ''
})

describe('The line about stops that are not on the map', () => {
  it('counts only the stops that need a place', () => {
    const off = [
      stop('a'),
      stop('b', { location: { name: 'Belém' } }),
      stop('c', { location: { name: 'Baixa', ...PLACE } }),
      stop('d', { type: 'rest' }),
      stop('e', { skipped: true }),
    ]
    expect(show(off).text()).toBe('2 stops are not on the map.')
    expect(show([off[2], off[3]]).text()).toBe('')
  })

  it('opens the map at once for one stop, and asks for its place', async () => {
    const wrapper = show([stop('a', { location: { name: 'Lisbon Airport' } })])
    expect(wrapper.text()).toBe('Stop a is not on the map.')
    await openMap(wrapper)
    expect(map(wrapper).props('name')).toBe('Lisbon Airport')
    expect(map(wrapper).props('around')).toEqual([{ lat: 38.7, lng: -9.1 }])

    map(wrapper).vm.$emit('back')
    await flushPromises()
    expect(map(wrapper).exists()).toBe(false)
    wrapper.unmount()
  })

  it('gives a stop its place, and the list gets shorter', async () => {
    const all = [
      stop('a', { location: { name: 'Belém', address: 'Rua 1' } }),
      stop('b'),
    ]
    const wrapper = show(all)
    await openMap(wrapper)
    expect(rows()).toHaveLength(2)
    ;(rows()[0] as HTMLElement).click()
    await flushPromises()

    map(wrapper).vm.$emit('take', PLACE)
    await wrapper.setProps({ itemsByDayId: new Map([['day', [all[1]]]]) })
    await flushPromises()
    expect(updateItem).toHaveBeenCalledWith({
      id: 'a',
      location: { name: 'Belém', address: 'Rua 1', ...PLACE },
    })
    expect(rows()).toHaveLength(1)
    wrapper.unmount()
  })

  it('keeps the stop in the list when the save fails', async () => {
    updateItem.mockImplementation(() => {
      error.value = 'Tabiki could not save the stop. Try again.'
      return Promise.reject(new Error('disk'))
    })
    const wrapper = show([stop('a'), stop('b')])
    await openMap(wrapper)
    ;(rows()[0] as HTMLElement).click()
    await flushPromises()
    map(wrapper).vm.$emit('take', PLACE)
    await flushPromises()
    expect(rows()).toHaveLength(2)
    expect(document.body.textContent).toContain(
      'Tabiki could not save the stop. Try again.',
    )
    wrapper.unmount()
  })
})
