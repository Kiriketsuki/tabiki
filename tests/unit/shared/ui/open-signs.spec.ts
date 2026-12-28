import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperFold, PaperRow } from '@/shared/ui/paper'

const signOf = (attrs: Record<string, unknown>) =>
  mount(PaperRow, { props: { label: '1', name: 'Lisbon' }, attrs })
    .getComponent(FieldIcon)
    .props('name')

describe('the sign of a row', () => {
  it('points to the right when the row leads to another page', () => {
    expect(signOf({})).toBe('next')
  })

  it('points down when the row opens at its place, and up to close it', () => {
    expect(signOf({ 'aria-expanded': 'false' })).toBe('down')
    expect(signOf({ 'aria-expanded': false })).toBe('down')
    expect(signOf({ 'aria-expanded': true })).toBe('up')
  })
})

describe('words that open more', () => {
  it('turn their arrow while they are open', async () => {
    const wrapper = mount(PaperFold, {
      props: { label: 'Other stops' },
      slots: { default: '<p>Tram</p>' },
    })
    const sign = () => wrapper.getComponent(FieldIcon).props('name')
    expect(sign()).toBe('down')
    const details = wrapper.element as HTMLDetailsElement
    details.open = true
    await wrapper.trigger('toggle')
    expect(wrapper.emitted('update:open')?.at(-1)).toEqual([true])
    expect(sign()).toBe('up')
  })
})
