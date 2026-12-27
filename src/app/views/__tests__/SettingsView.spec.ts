import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SettingsView from '../SettingsView.vue'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { makeMockAdapter } from '@test/helpers/makeMockAdapter'

const mockTheme = {
  currentTheme: 'system',
  setTheme: vi.fn(),
}

const setDefaultHomeCurrencySpy = vi.fn()

const mockPrefs = {
  tripCardStyle: 'compact',
  defaultHomeCurrency: 'USD',
  guidedPlanningEnabled: false,
  setTripCardStyle: vi.fn(),
  setGuidedPlanningEnabled: vi.fn(),
  setDefaultHomeCurrency: setDefaultHomeCurrencySpy,
}

vi.mock('@/shared/theme/useThemeStore', () => ({
  useThemeStore: () => mockTheme,
}))

vi.mock('@/shared/stores/preferences-store', () => ({
  usePreferencesStore: () => mockPrefs,
}))

describe('SettingsView', () => {
  beforeEach(() => {
    mockTheme.setTheme.mockClear()
    mockPrefs.setTripCardStyle.mockClear()
    mockPrefs.setGuidedPlanningEnabled.mockClear()
    setDefaultHomeCurrencySpy.mockClear()
    mockPrefs.defaultHomeCurrency = 'USD'
    mockPrefs.guidedPlanningEnabled = false
  })

  it('renders the preferred base currency in the trip defaults section', () => {
    const wrapper = mount(SettingsView)

    const currencyPicker = wrapper.find('select')
    expect(currencyPicker.exists()).toBe(true)
    expect((currencyPicker.element as HTMLSelectElement).value).toBe('USD')
  })

  it('persists base currency changes through the preferences store', async () => {
    const wrapper = mount(SettingsView)
    const currencyPicker = wrapper.find('select')

    await currencyPicker.setValue('EUR')

    expect(setDefaultHomeCurrencySpy).toHaveBeenCalledWith('EUR')
  })

  it('renders the planning section between trip cards and trip defaults', () => {
    const wrapper = mount(SettingsView)

    const sectionTitles = wrapper
      .findAll('.settings__section-title')
      .map((node) => node.text())

    expect(sectionTitles).toEqual([
      'Backup',
      'Appearance',
      'Trip Cards',
      'Planning',
      'Trip Defaults',
      'Danger Zone',
    ])
  })

  it('shows both backup actions and a reminder for an old backup', () => {
    localStorage.setItem('tabiki.lastBackup', '1')
    try {
      const section = mount(SettingsView, {
        global: { provide: { [DB_KEY]: makeMockAdapter() } },
      }).get('[aria-labelledby="backup-title"]')
      expect(section.findAll('button').map((button) => button.text())).toEqual([
        'Back up everything',
        'Restore',
      ])
      expect(section.text()).toContain('Save a new backup this week.')
    } finally {
      localStorage.removeItem('tabiki.lastBackup')
    }
  })

  it('shows the guided planning toggle state from preferences', () => {
    mockPrefs.guidedPlanningEnabled = true

    const wrapper = mount(SettingsView)
    const guidedGroup = wrapper.get(
      '[aria-label="Show guided hints when planning"]',
    )
    const buttons = guidedGroup.findAll('button')

    expect(buttons[0]?.text()).toBe('On')
    expect(buttons[0]?.classes()).toContain('settings__segment--active')
    expect(buttons[1]?.classes()).not.toContain('settings__segment--active')
  })

  it('persists guided planning changes through the preferences store', async () => {
    const wrapper = mount(SettingsView)
    const guidedGroup = wrapper.get(
      '[aria-label="Show guided hints when planning"]',
    )
    const buttons = guidedGroup.findAll('button')

    await buttons[0]?.trigger('click')

    expect(mockPrefs.setGuidedPlanningEnabled).toHaveBeenCalledWith(true)
  })
})
