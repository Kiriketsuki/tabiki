import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { nextTick, ref } from 'vue'
import DestinationList from '@/domains/trip/components/DestinationList.vue'
import type { DestinationDraft } from '@/domains/trip/destination-drafts'

const LISBON = {
  ...{ key: 'lisbon', id: 'lisbon', name: 'Destination 1' },
  ...{ country: '', place: '38.71, -9.14' },
}

function openList(start: readonly DestinationDraft[] = [LISBON]) {
  const drafts = ref(start)
  const list = mount(DestinationList, {
    attachTo: document.body,
    props: {
      modelValue: drafts.value,
      'onUpdate:modelValue': async (next: readonly DestinationDraft[]) => {
        drafts.value = next
        await list.setProps({ modelValue: next })
      },
    },
  })
  const field = (label: string) => {
    const found = list.findAll('label').find((one) => one.text() === label)!
    return list.get(`[id="${found.attributes('for')}"]`)
  }
  const check = () => (list.vm as unknown as { check(): boolean }).check()
  return { list, drafts, field, check }
}

describe('the destinations in Edit trip', () => {
  afterEach(() => (document.body.innerHTML = ''))

  it('give "Destination 1" a real name', async () => {
    const { list, drafts, field } = openList()
    await list.get('.paper-row').trigger('click')
    await field('Name').setValue('Lisbon')
    expect(drafts.value).toEqual([{ ...LISBON, name: 'Lisbon' }])
  })

  it('take a new destination and put the person in its name', async () => {
    const { list, drafts, field } = openList([])
    await list.get('.destination-list__add').trigger('click')
    await nextTick()
    expect(document.activeElement).toBe(field('Name').element)
    await field('Name').setValue('Porto')
    expect(drafts.value).toMatchObject([{ name: 'Porto', place: '' }])
    expect(list.text()).toContain('Not on the map')
  })

  it('lose a destination with one tap', async () => {
    const { list, drafts } = openList()
    await list.get('.paper-row').trigger('click')
    await list.get('[aria-label="Remove Destination 1"]').trigger('click')
    expect(drafts.value).toEqual([])
  })

  it.each([
    [{ name: ' ' }, 'Name', 'Give this destination a name, or remove it.'],
    [
      { place: 'Lisbon' },
      'Place on the map',
      'Type two numbers, for example 38.71, -9.14.',
    ],
  ])('stop the save for %o and open the field', async (part, label, text) => {
    const { list, field, check } = openList([{ ...LISBON, ...part }])
    expect(check()).toBe(false)
    await nextTick()
    await nextTick()
    expect(list.get('[role="alert"]').text()).toBe(text)
    expect(document.activeElement).toBe(field(label).element)
  })
})
