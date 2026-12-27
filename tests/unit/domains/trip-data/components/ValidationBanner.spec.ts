import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import ValidationBanner from '@/domains/trip-data/components/ValidationBanner.vue'

const error = { code: 'E1', message: 'Day has no date', severity: 'error' }
const warning = { code: 'W1', message: 'No cost set', severity: 'warning' }

function mountBanner(errors = [error]) {
  return mount(ValidationBanner, {
    props: { errors, warnings: [warning] } as never,
  })
}

describe('ValidationBanner', () => {
  it('gives the severity of each row as text', () => {
    const wrapper = mountBanner()

    const rows = wrapper.findAll('li')
    expect(rows[0]?.find('.sr-only').text()).toBe('To correct:')
    expect(rows[1]?.find('.sr-only').text()).toBe('To check:')
  })

  it('hides the code of a problem', () => {
    const wrapper = mountBanner()

    expect(wrapper.text()).toContain('Day has no date')
    expect(wrapper.text()).not.toContain('E1')
  })

  it('keeps the rows outside the button, so a screen reader reads each row', async () => {
    const wrapper = mountBanner([])
    const button = wrapper.find('button')
    expect(button.attributes('aria-expanded')).toBe('false')
    await button.trigger('click')

    expect(button.attributes('aria-expanded')).toBe('true')
    expect(button.find('li').exists()).toBe(false)
    expect(wrapper.find('[role="button"]').exists()).toBe(false)
  })

  it('opens the reasons that stop the import, also when they come later', async () => {
    const wrapper = mountBanner([])
    expect(wrapper.text()).not.toContain('Tabiki cannot import this trip yet.')

    await wrapper.setProps({ errors: [error] } as never)

    expect(wrapper.attributes('role')).toBe('alert')
    expect(wrapper.text()).toContain('1 thing to correct')
    expect(wrapper.text()).toContain('Tabiki cannot import this trip yet.')
    expect(wrapper.text()).toContain('Day has no date')
  })
})
