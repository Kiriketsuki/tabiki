import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { routeLocationKey } from 'vue-router'
import { expect, it, vi } from 'vitest'
import App from '@/app/App.vue'
import { logger } from '@/shared/logger'
import { reportLog } from '@/shared/report-log'

const frame = vi.hoisted(() => ({ failsIn: 'setup' }))

vi.mock('@/app/layouts/AppShell.vue', () => ({
  default: {
    setup() {
      if (frame.failsIn === 'setup') throw new Error('Sample frame error')
    },
    render() {
      if (frame.failsIn === 'render') throw new Error('Sample frame error')
      return null
    },
  },
}))

it.each(['setup', 'render'])(
  'shows the way back when the frame fails in %s',
  async (where) => {
    frame.failsIn = where
    const log = vi.spyOn(logger, 'error').mockImplementation(() => {})
    try {
      const app = mount(App, {
        global: {
          provide: { [routeLocationKey as symbol]: { meta: {} } },
          stubs: { RecoveryActions: true, FullPhoneDialog: true },
        },
      })
      await nextTick()
      expect(app.get('h1').text()).toBe('Tabiki could not open this page.')
      expect(app.text()).toContain('Your trips are still on this device.')
      expect(app.get('button').text()).toBe('Try again')
      // The report also works if the separate file for backup never arrives.
      expect(app.text()).toContain('Make a report')
      expect(reportLog()?.faults.at(-1)?.code).toBe('frame')
      expect(localStorage.getItem('tabiki:report')).not.toContain(
        'Sample frame error',
      )
      expect(app.text()).not.toContain('Sample frame error')
      expect(log).toHaveBeenCalled()
      app.unmount()
    } finally {
      localStorage.removeItem('tabiki:report')
      log.mockRestore()
    }
  },
)
