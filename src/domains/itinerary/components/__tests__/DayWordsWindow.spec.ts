import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { computed, ref } from 'vue'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import DayWordsWindow from '../DayWordsWindow.vue'
import { pressWhenReady } from '@test/helpers/ready-button'

const save = vi.fn()
const saving = ref(false)
const error = ref<string | null>(null)
const readOnly = ref(false)

vi.mock('../../composables/use-day-words', () => ({
  useDayWords: () => ({ save, saving, error }),
}))
vi.mock('@/domains/trip/composables/use-trip-read-only', () => ({
  useTripReadOnly: () => computed(() => readOnly.value),
}))

const DAY: PersistedDay = {
  id: 'day-4',
  trip_id: 'trip-1',
  format_version: '1.0',
  date: '2027-05-13',
  day_number: 4,
  title: 'Castle and aquarium',
  body: 'Take the tram',
}

async function open(day = DAY) {
  const wrapper = mount(DayWordsWindow, {
    props: { open: false, day },
    attachTo: document.body,
  })
  await wrapper.setProps({ open: true })
  await flushPromises()
  const button = (name: string) => {
    const found = wrapper.findAll('button').find((one) => one.text() === name)
    if (!found) throw new Error(`There is no button ${name}`)
    return found
  }
  return { wrapper, button, field: () => wrapper.get('textarea') }
}

enableAutoUnmount(afterEach)

describe('the window for the words of a day', () => {
  beforeEach(() => {
    // The test page has no window of its own kind.
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true
    }
    HTMLDialogElement.prototype.close = function () {
      this.open = false
    }
    save.mockReset().mockResolvedValue(true)
    error.value = null
    readOnly.value = false
  })

  it('opens with both texts, and Save waits for a change', async () => {
    const { wrapper, button, field } = await open()
    expect(wrapper.text()).toContain('Day 4 · Thu 13 May')
    expect(field().element.value).toBe('Take the tram')
    const name = wrapper.get('input')
    expect(name.element.value).toBe('Castle and aquarium')
    expect(document.activeElement).toBe(name.element)
    expect(button('Save').attributes('disabled')).toBeDefined()
  })

  it('saves both texts without spaces at their edges, and closes', async () => {
    const { wrapper, button, field } = await open()
    await wrapper.get('input').setValue(' Castle ')
    await field().setValue('\n Take the bus\n\nThen walk \n')
    await button('Save').trigger('click')
    await flushPromises()
    expect(save).toHaveBeenCalledWith(DAY, {
      title: 'Castle',
      body: 'Take the bus\n\nThen walk',
    })
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('leaves the text that the person did not change as it is', async () => {
    const day = { ...DAY, title: ' Castle ', body: '  A list\n  of two \n' }
    const { wrapper, button, field } = await open(day)
    await wrapper.get('input').setValue('Trams')
    await button('Save').trigger('click')
    expect(save).toHaveBeenLastCalledWith(day, {
      title: 'Trams',
      body: day.body,
    })
    await wrapper.setProps({ open: false })
    await wrapper.setProps({ open: true })
    await flushPromises()
    await field().setValue('Another list')
    await button('Save').trigger('click')
    expect(save).toHaveBeenLastCalledWith(day, {
      title: day.title,
      body: 'Another list',
    })
  })

  it('stays open with the typed text when the save fails', async () => {
    save.mockImplementation(() => {
      error.value = 'This phone is full.'
      return Promise.resolve(false)
    })
    const { wrapper, button, field } = await open()
    await field().setValue('A long story')
    await button('Save').trigger('click')
    await flushPromises()
    expect(wrapper.emitted('close')).toBeUndefined()
    expect(wrapper.get('[role="alert"]').text()).toBe('This phone is full.')
    expect(field().element.value).toBe('A long story')
  })

  it('compares with the text that it opened, not with a newer one', async () => {
    const { wrapper, button, field } = await open()
    await field().setValue('Mine')
    await wrapper.setProps({ day: { ...DAY, body: 'From another window' } })
    expect(field().element.value).toBe('Mine')
    await button('Save').trigger('click')
    expect(save).toHaveBeenCalledWith(DAY, {
      title: 'Castle and aquarium',
      body: 'Mine',
    })
  })

  it('asks before it drops a change', async () => {
    const { wrapper, button, field } = await open()
    await field().setValue('Half a thought')
    await wrapper.get('[aria-label="Close"]').trigger('click')
    expect(wrapper.emitted('close')).toBeUndefined()
    expect(wrapper.text()).toContain('Leave without saving?')
    await pressWhenReady(() => button('Leave'))
    expect(wrapper.emitted('close')).toHaveLength(1)
    expect(save).not.toHaveBeenCalled()
  })

  it('closes only the question when the person closes again', async () => {
    const { wrapper, field } = await open()
    await field().setValue('Half a thought')
    await wrapper.get('[aria-label="Close"]').trigger('click')
    await wrapper.get('[aria-label="Close"]').trigger('click')
    await flushPromises()
    expect(wrapper.text()).not.toContain('Leave without saving?')
    expect(wrapper.emitted('close')).toBeUndefined()
    expect(field().element.value).toBe('Half a thought')
  })

  it('takes the question away when the person saves, also if it fails', async () => {
    save.mockResolvedValueOnce(false)
    const { wrapper, button, field } = await open()
    await field().setValue('Half a thought')
    await wrapper.get('[aria-label="Close"]').trigger('click')
    expect(wrapper.text()).toContain('Leave without saving?')

    await button('Save').trigger('click')
    await flushPromises()
    expect(wrapper.emitted('close')).toBeUndefined()
    expect(wrapper.text()).not.toContain('Leave without saving?')
  })

  it('lets a viewer read all lines and change nothing', async () => {
    readOnly.value = true
    const { wrapper } = await open()
    expect(wrapper.text()).toContain('Take the tram')
    expect(wrapper.text()).toContain('Castle and aquarium')
    expect(wrapper.find('textarea, input').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Save')
  })
})
