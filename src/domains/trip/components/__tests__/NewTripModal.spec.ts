import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import NewTripModal from '../NewTripModal.vue'

vi.mock('@headlessui/vue', () => {
  return {
    Dialog: {
      emits: ['close'],
      template: '<div><slot /></div>',
    },
    DialogPanel: {
      template: '<div><slot /></div>',
    },
    DialogTitle: {
      template: '<h2><slot /></h2>',
    },
    Popover: {
      template: '<div><slot :open="false" :close="() => {}" /></div>',
    },
    PopoverButton: {
      template: '<button><slot /></button>',
    },
    PopoverPanel: {
      template: '<div><slot /></div>',
    },
    TransitionChild: {
      template: '<div><slot /></div>',
    },
    TransitionRoot: {
      props: ['show'],
      template: '<div v-if="show"><slot /></div>',
    },
  }
})

describe('NewTripModal', () => {
  function mountModal(props: Record<string, unknown> = {}) {
    return mount(NewTripModal, {
      props: {
        open: true,
        ...props,
      },
      attachTo: document.body,
    })
  }

  it('renders shared DateField inputs for start and end dates', () => {
    const wrapper = mountModal()

    expect(wrapper.findAllComponents({ name: 'DateField' })).toHaveLength(2)
    expect(wrapper.findAll('input[type="date"]')).toHaveLength(0)
  })

  it('submits ISO dates from DateField values', async () => {
    const wrapper = mountModal()
    const textInputs = wrapper.findAll('input[type="text"]')

    await textInputs[0].setValue('Kyoto Winter')
    await textInputs[1].setValue('2026-06-10')
    await textInputs[1].trigger('keydown', { key: 'Enter' })
    await textInputs[2].setValue('2026-06-14')
    await textInputs[2].trigger('keydown', { key: 'Enter' })
    await wrapper.find('form').trigger('submit.prevent')

    expect(wrapper.emitted('submit')).toEqual([
      [
        {
          name: 'Kyoto Winter',
          start_date: '2026-06-10',
          end_date: '2026-06-14',
        },
      ],
    ])
  })
})
