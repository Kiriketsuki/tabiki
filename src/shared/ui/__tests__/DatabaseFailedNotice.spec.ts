import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { DATABASE_FAILED_KEY } from '@/shared/db/database-status'
import DatabaseFailedNotice from '../DatabaseFailedNotice.vue'

describe('DatabaseFailedNotice', () => {
  it('shows nothing when the database opened', () => {
    const wrapper = mount(DatabaseFailedNotice)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('says what happened and offers a reload when the database failed', () => {
    const wrapper = mount(DatabaseFailedNotice, {
      global: { provide: { [DATABASE_FAILED_KEY as symbol]: true } },
    })
    expect(wrapper.get('[role="alert"]').text()).toContain(
      'Your trips did not open',
    )
    expect(wrapper.get('button').text()).toBe('Reload')
  })
})
