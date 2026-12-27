import { mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import PageNotice from '@/app/components/PageNotice.vue'

vi.mock('@/app/page-files', () => ({
  pageState: 'missing',
  loadWantedPage: vi.fn(),
}))
vi.mock('@/app/app-update', () => ({
  updateReady: true,
  updating: false,
  updateApp: vi.fn(),
}))

it('shows only the missing page message while an update waits', () => {
  const notice = mount(PageNotice)
  expect(notice.get('[role=alert]').text()).toContain('Try again')
  expect(notice.findAll('button')).toHaveLength(1)
  expect(notice.text()).not.toContain('Update')
  notice.unmount()
})
