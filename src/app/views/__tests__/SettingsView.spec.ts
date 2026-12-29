import { config, flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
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
  defaultHomeCurrency: 'USD',
  guidedPlanningEnabled: false,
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
    config.global.plugins = [createPinia()]
    mockTheme.setTheme.mockClear()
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

  it('shows an address for questions only when the build has one', () => {
    expect(mount(SettingsView).text()).not.toContain('Questions about Tabiki')

    vi.stubEnv('VITE_CONTACT', 'hello@tabiki.example')
    const link = mount(SettingsView).get('a[href^="mailto:"]')
    expect(link.text()).toBe('hello@tabiki.example')
    expect(link.attributes('href')).toBe('mailto:hello@tabiki.example')
    vi.unstubAllEnvs()
  })

  it('persists base currency changes through the preferences store', async () => {
    const wrapper = mount(SettingsView)
    const currencyPicker = wrapper.find('select')

    await currencyPicker.setValue('EUR')

    expect(setDefaultHomeCurrencySpy).toHaveBeenCalledWith('EUR')
  })

  it('puts first what a person needs on a journey', () => {
    const wrapper = mount(SettingsView)

    const sectionTitles = wrapper
      .findAll('.settings__section-title')
      .map((node) => node.text())

    expect(sectionTitles).toEqual([
      'Backup',
      'Without a signal',
      'Colours',
      'New trips',
      'Tips for the first trip',
      'Test a travel day',
      'Something is wrong?',
      'Delete all trips',
    ])
  })

  it('explains what happens if a group link stays open', () => {
    const view = mount(SettingsView)
    const section = view.get('section:has(.delete-all)')
    expect(section.get('p').text()).toBe(
      'Deletes all trips, bookings and files on this device. Tabiki stops your links for a group first, and asks you again if one stays open. Save a backup first.',
    )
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

  it('writes the date of the last backup with the name of the month', () => {
    const noon = new Date(2026, 11, 27, 12).getTime()
    vi.stubGlobal('localStorage', { getItem: () => String(noon) })
    try {
      const wrapper = mount(SettingsView, {
        global: { provide: { [DB_KEY]: makeMockAdapter() } },
      })
      expect(wrapper.text()).toContain(
        'Last backup on this device: Sun 27 Dec 2026',
      )
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('shows the guided planning toggle state from preferences', () => {
    mockPrefs.guidedPlanningEnabled = true

    const wrapper = mount(SettingsView)
    const guidedGroup = wrapper.get('[aria-label="Tips for the first trip"]')
    const buttons = guidedGroup.findAll('button')

    expect(buttons[0]?.text()).toBe('On')
    expect(buttons[0]?.attributes('aria-pressed')).toBe('true')
    expect(buttons[1]?.attributes('aria-pressed')).toBe('false')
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

  it('says what the file holds', () => {
    const view = mount(SettingsView, {
      global: { provide: { [DB_KEY]: makeMockAdapter() } },
    })
    const backup = view.get('[aria-labelledby="backup-title"]')
    const inSight = backup.findAll(':scope > p').map((p) => p.text())
    expect(inSight.join(' ')).toMatch(/codes and links\. Keep it\s+private\./)
    const hint = backup.get('details').text()
    expect(hint).toContain('booking codes')
    expect(hint).toContain('email address')
    expect(hint).toContain('until you stop the link')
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
    const guidedGroup = wrapper.get('[aria-label="Tips for the first trip"]')
    const buttons = guidedGroup.findAll('button')

    await buttons[0]?.trigger('click')

    expect(mockPrefs.setGuidedPlanningEnabled).toHaveBeenCalledWith(true)
  })
})
