import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import GenericFields from '@/domains/booking/components/GenericFields.vue'

it('keeps the other details of a booking when a person changes an own field', async () => {
  const details = { custom_fields: { Seat: '12A' }, terminal: 'T1' }
  const wrapper = mount(GenericFields, { props: { modelValue: details } })

  await wrapper.findAll('input')[1].setValue('14C')
  for (const button of wrapper.findAll('button')) await button.trigger('click')

  const saved = wrapper.emitted('update:modelValue')!.map(([value]) => value)
  expect(saved).toHaveLength(3)
  for (const value of saved) expect(value).toMatchObject({ terminal: 'T1' })
  expect(saved[0]).toEqual({ custom_fields: { Seat: '14C' }, terminal: 'T1' })
})
