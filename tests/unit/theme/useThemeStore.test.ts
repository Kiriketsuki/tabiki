import { describe, it, expect, vi, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'

// matchMedia mock — must be set up before any store import triggers getSystemTheme()
const mockMatchMedia = {
  matches: false,
  addEventListener: vi.fn(),
}

vi.spyOn(window, 'matchMedia').mockReturnValue(
  mockMatchMedia as unknown as MediaQueryList,
)

// localStorage mock — jsdom with opaque origins does not provide a working localStorage
const storageMap = new Map<string, string>()
const mockLocalStorage = {
  getItem: vi.fn((key: string) => storageMap.get(key) ?? null),
  setItem: vi.fn((key: string, value: string) => storageMap.set(key, value)),
  removeItem: vi.fn((key: string) => storageMap.delete(key)),
}
Object.defineProperty(window, 'localStorage', { value: mockLocalStorage })

import { useThemeStore } from '@/shared/theme/useThemeStore'

const STORAGE_KEY = 'trkip:theme'

describe('useThemeStore', () => {
  beforeEach(() => {
    // Reset matchMedia mock for each test
    mockMatchMedia.matches = false
    mockMatchMedia.addEventListener = vi.fn()

    // Clear storage and mock call history
    storageMap.clear()
    mockLocalStorage.getItem.mockClear()
    mockLocalStorage.setItem.mockClear()
    mockLocalStorage.removeItem.mockClear()

    setActivePinia(createPinia())
  })

  // -------------------------------------------------------------------------
  // Default state
  // -------------------------------------------------------------------------

  describe('default state', () => {
    it('starts as system when no localStorage value exists', () => {
      const store = useThemeStore()
      expect(store.currentTheme).toBe('system')
    })

    it('resolvedTheme defaults to light when OS prefers light', () => {
      mockMatchMedia.matches = false
      const store = useThemeStore()
      expect(store.resolvedTheme).toBe('light')
    })

    it('resolvedTheme defaults to dark when OS prefers dark', () => {
      mockMatchMedia.matches = true
      const store = useThemeStore()
      expect(store.currentTheme).toBe('system')
      expect(store.resolvedTheme).toBe('dark')
    })
  })

  it('keeps plain names on this device until the person turns them off', () => {
    const store = useThemeStore()
    expect(store.plainLetters).toBe(false)
    store.setPlainLetters(true)
    expect(storageMap.get(STORAGE_KEY)).toBeUndefined()
    setActivePinia(createPinia())
    expect(useThemeStore().plainLetters).toBe(true)
    useThemeStore().setPlainLetters(false)
    setActivePinia(createPinia())
    expect(useThemeStore().plainLetters).toBe(false)
  })

  it('can change the letters for this visit if the device cannot save the choice', () => {
    const store = useThemeStore()
    mockLocalStorage.setItem.mockImplementationOnce(() => {
      throw new Error('No space')
    })
    store.setPlainLetters(true)
    expect(store.plainLetters).toBe(true)
    setActivePinia(createPinia())
    expect(useThemeStore().plainLetters).toBe(false)
  })

  // -------------------------------------------------------------------------
  // localStorage persistence
  // -------------------------------------------------------------------------

  describe('localStorage persistence', () => {
    it('setTheme("dark") writes dark to localStorage', () => {
      const store = useThemeStore()
      store.setTheme('dark')
      expect(mockLocalStorage.setItem).toHaveBeenCalledWith(STORAGE_KEY, 'dark')
      expect(storageMap.get(STORAGE_KEY)).toBe('dark')
    })

    it('setTheme("light") writes light to localStorage', () => {
      const store = useThemeStore()
      store.setTheme('light')
      expect(mockLocalStorage.setItem).toHaveBeenCalledWith(
        STORAGE_KEY,
        'light',
      )
      expect(storageMap.get(STORAGE_KEY)).toBe('light')
    })

    it('setTheme("system") removes the key from localStorage', () => {
      storageMap.set(STORAGE_KEY, 'dark')
      const store = useThemeStore()
      store.setTheme('system')
      expect(mockLocalStorage.removeItem).toHaveBeenCalledWith(STORAGE_KEY)
      expect(storageMap.has(STORAGE_KEY)).toBe(false)
    })

    it('a new store instance reads back the persisted dark choice', () => {
      const store = useThemeStore()
      store.setTheme('dark')

      // Create a fresh pinia — simulates a page reload
      setActivePinia(createPinia())
      const store2 = useThemeStore()
      expect(store2.currentTheme).toBe('dark')
    })

    it('a new store instance reads back the persisted light choice', () => {
      const store = useThemeStore()
      store.setTheme('light')

      setActivePinia(createPinia())
      const store2 = useThemeStore()
      expect(store2.currentTheme).toBe('light')
    })

    it('a new store instance defaults to system when localStorage is empty', () => {
      setActivePinia(createPinia())
      const store = useThemeStore()
      expect(store.currentTheme).toBe('system')
    })
  })

  // -------------------------------------------------------------------------
  // toggleTheme cycling
  // -------------------------------------------------------------------------

  describe('toggleTheme cycling', () => {
    it('cycles light → dark → system → light', () => {
      const store = useThemeStore()

      store.setTheme('light')
      expect(store.currentTheme).toBe('light')

      store.toggleTheme()
      expect(store.currentTheme).toBe('dark')

      store.toggleTheme()
      expect(store.currentTheme).toBe('system')

      store.toggleTheme()
      expect(store.currentTheme).toBe('light')
    })

    it('cycles from dark onward', () => {
      const store = useThemeStore()
      store.setTheme('dark')

      store.toggleTheme()
      expect(store.currentTheme).toBe('system')

      store.toggleTheme()
      expect(store.currentTheme).toBe('light')

      store.toggleTheme()
      expect(store.currentTheme).toBe('dark')
    })
  })

  // -------------------------------------------------------------------------
  // OS-sync reactivity
  // -------------------------------------------------------------------------

  describe('OS-sync reactivity', () => {
    it('resolvedTheme tracks systemThemeSignal when currentTheme is system', () => {
      mockMatchMedia.matches = false
      const store = useThemeStore()

      expect(store.currentTheme).toBe('system')
      expect(store.resolvedTheme).toBe('light')
    })

    it('updates resolvedTheme when OS changes to dark', () => {
      mockMatchMedia.matches = false
      const store = useThemeStore()

      expect(store.resolvedTheme).toBe('light')

      // Simulate OS change to dark
      mockMatchMedia.matches = true
      const changeCall = mockMatchMedia.addEventListener.mock.calls.find(
        (call: unknown[]) => call[0] === 'change',
      )
      expect(changeCall).toBeDefined()
      const changeHandler = changeCall![1] as () => void
      changeHandler()

      expect(store.resolvedTheme).toBe('dark')
    })

    it('does not update resolvedTheme on OS change when currentTheme is not system', () => {
      mockMatchMedia.matches = false
      const store = useThemeStore()
      store.setTheme('light')

      // Simulate OS change to dark
      mockMatchMedia.matches = true
      const changeCall = mockMatchMedia.addEventListener.mock.calls.find(
        (call: unknown[]) => call[0] === 'change',
      )
      const changeHandler = changeCall![1] as () => void
      changeHandler()

      // Still light because the user explicitly chose light
      expect(store.resolvedTheme).toBe('light')
    })
  })

  // -------------------------------------------------------------------------
  // applyThemeToDocument
  // -------------------------------------------------------------------------

  describe('applyThemeToDocument', () => {
    it('sets data-theme on document.documentElement', () => {
      const store = useThemeStore()
      store.setTheme('dark')
      expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    })

    it('applies theme immediately on store creation via watchEffect', () => {
      mockMatchMedia.matches = false
      useThemeStore()
      // resolvedTheme is 'light' (system + OS prefers light)
      expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    })

    it('updates data-theme when theme changes', () => {
      const store = useThemeStore()

      store.setTheme('dark')
      expect(document.documentElement.getAttribute('data-theme')).toBe('dark')

      store.setTheme('light')
      expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    })
  })

  // -------------------------------------------------------------------------
  // localStorage error handling (catch blocks)
  // -------------------------------------------------------------------------

  describe('localStorage error handling', () => {
    it('defaults to system when localStorage.getItem throws', () => {
      mockLocalStorage.getItem.mockImplementation(() => {
        throw new Error('SecurityError')
      })
      setActivePinia(createPinia())
      const store = useThemeStore()
      expect(store.currentTheme).toBe('system')
    })

    it('silently ignores when localStorage.setItem throws', () => {
      mockLocalStorage.setItem.mockImplementation(() => {
        throw new Error('QuotaExceeded')
      })
      const store = useThemeStore()
      expect(() => store.setTheme('dark')).not.toThrow()
      expect(store.currentTheme).toBe('dark')
    })

    it('silently ignores when localStorage.removeItem throws', () => {
      mockLocalStorage.removeItem.mockImplementation(() => {
        throw new Error('SecurityError')
      })
      const store = useThemeStore()
      expect(() => store.setTheme('system')).not.toThrow()
      expect(store.currentTheme).toBe('system')
    })
  })
})
