import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import ValidationBanner from '@/domains/trip-data/components/ValidationBanner.vue'

const error = { code: 'E1', message: 'Day has no date', severity: 'error' }
const warning = { code: 'W1', message: 'No cost set', severity: 'warning' }

function mountBanner() {
  return mount(ValidationBanner, {
    props: { errors: [error], warnings: [warning] } as never,
  })
}

describe('ValidationBanner', () => {
  it('gives the severity of each row as text', async () => {
    const wrapper = mountBanner()
    await wrapper.find('button').trigger('click')

    const rows = wrapper.findAll('li')
    expect(rows[0]?.find('.sr-only').text()).toBe('To correct:')
    expect(rows[1]?.find('.sr-only').text()).toBe('To check:')
  })

  it('hides the code of a problem', async () => {
    const wrapper = mountBanner()
    await wrapper.find('button').trigger('click')

    expect(wrapper.text()).toContain('Day has no date')
    expect(wrapper.text()).not.toContain('E1')
  })

  it('keeps the rows outside the button, so a screen reader reads each row', async () => {
    const wrapper = mountBanner()
    const button = wrapper.find('button')
    expect(button.attributes('aria-expanded')).toBe('false')
    await button.trigger('click')

    expect(button.attributes('aria-expanded')).toBe('true')
    expect(button.find('li').exists()).toBe(false)
    expect(wrapper.find('[role="button"]').exists()).toBe(false)
  })
})
