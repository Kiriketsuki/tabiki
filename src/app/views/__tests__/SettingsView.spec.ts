import { flushPromises, mount } from '@vue/test-utils'
import { strToU8, zipSync } from 'fflate'
import { BackupService } from '@/domains/trip-data/services/backup-service'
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
    vi.stubGlobal('localStorage', { getItem: () => '1' })
    try {
      const section = mount(SettingsView, {
        global: { provide: { [DB_KEY]: makeMockAdapter() } },
      }).get('[aria-labelledby="backup-title"]')
      expect(section.findAll('button').map((button) => button.text())).toEqual([
        'Back up everything',
        'Restore',
      ])
      expect(section.text()).toContain('Save a new backup this week.')
      expect(section.find('[role="status"]').exists()).toBe(false)
      expect(section.find('[aria-live="polite"]').exists()).toBe(true)
    } finally {
      vi.unstubAllGlobals()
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

  it('explains an unsupported version on the screen', async () => {
    const view = mount(SettingsView, {
      global: { provide: { [DB_KEY]: makeMockAdapter() } },
    })
    const input = view.get('input[type="file"]')
    const archive = zipSync(
      { 'manifest.json': strToU8('{"version":99}') },
      { level: 0 },
    )
    Object.defineProperty(input.element, 'files', {
      value: [{ arrayBuffer: () => Promise.resolve(archive.buffer) }],
    })
    await input.trigger('change')
    await flushPromises()
    expect(view.get('[role="alert"]').text()).toContain(
      'different version of Tabiki',
    )
  })

  it('explains when all trips already match', async () => {
    const restore = vi
      .spyOn(BackupService.prototype, 'restore')
      .mockResolvedValue('identical')
    try {
      const view = mount(SettingsView, {
        global: { provide: { [DB_KEY]: makeMockAdapter() } },
      })
      const input = view.get('input[type="file"]')
      Object.defineProperty(input.element, 'files', {
        value: [{ arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) }],
      })
      await input.trigger('change')
      await flushPromises()
      expect(view.get('[role="status"]').text()).toBe(
        'Your trips already match this backup.',
      )
    } finally {
      restore.mockRestore()
    }
  })

  it('reports missing files and skipped trips next to the backup controls', async () => {
    const create = vi
      .spyOn(BackupService.prototype, 'create')
      .mockImplementation(
        (
          skipped?: (name: string) => void,
          skippedTrip?: (name: string) => void,
        ) => {
          skipped?.('ticket.pdf')
          skippedTrip?.('Portugal Sample')
          return Promise.resolve(new Uint8Array())
        },
      )
    vi.stubGlobal('navigator', { canShare: () => true, share: vi.fn() })
    try {
      const view = mount(SettingsView, {
        global: { provide: { [DB_KEY]: makeMockAdapter() } },
      })
      await view.get('.settings__backup button').trigger('click')
      await flushPromises()
      const warnings = view
        .findAll('[role="alert"]')
        .map((alert) => alert.text())
        .join(' ')
      expect(warnings).toContain('ticket.pdf')
      expect(warnings).toContain('Portugal Sample')
    } finally {
      create.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it('leaves the reminder alone when there are no trips', async () => {
    const setItem = vi.fn()
    vi.stubGlobal('localStorage', { getItem: () => '1', setItem })
    vi.stubGlobal('navigator', { canShare: () => true, share: vi.fn() })
    try {
      const view = mount(SettingsView, {
        global: { provide: { [DB_KEY]: makeMockAdapter() } },
      })
      await view.get('.settings__backup button').trigger('click')
      await flushPromises()
      expect(view.text()).toContain('no trips to back up')
      expect(view.text()).toContain('Save a new backup this week.')
      expect(setItem).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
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
