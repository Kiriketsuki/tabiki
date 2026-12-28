import { defineStore } from 'pinia'
import { ref, computed, watchEffect } from 'vue'

/** The three possible theme settings a user can choose */
export type ThemeChoice = 'light' | 'dark' | 'system'

/** The resolved theme that is actually applied to the document */
export type ResolvedTheme = 'light' | 'dark'

const STORAGE_KEY = 'trkip:theme'
const LETTERS_KEY = 'trkip:plain-letters'
const DATA_ATTR = 'data-theme'

/** Each device keeps its own choice, even for a shared trip. */
function readPlainLetters(): boolean {
  try {
    return localStorage.getItem(LETTERS_KEY) === 'on'
  } catch {
    return false
  }
}

/**
 * Reads the user's saved theme preference from localStorage.
 * Returns null if no valid preference is stored.
 */
function readStoredTheme(): ThemeChoice | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored === 'light' || stored === 'dark') {
      return stored
    }
    return null // null means "use system default" — 'system' is never written to storage
  } catch {
    // localStorage may be unavailable in some private browsing contexts
    return null
  }
}

/**
 * Persists the user's theme choice to localStorage.
 * When choice is 'system', the key is removed so the default behaviour is restored.
 */
function writeStoredTheme(choice: ThemeChoice): void {
  try {
    if (choice === 'system') {
      localStorage.removeItem(STORAGE_KEY)
    } else {
      localStorage.setItem(STORAGE_KEY, choice)
    }
  } catch {
    // Silently ignore — theme will still work in-session
  }
}

/**
 * Queries the OS/browser colour scheme preference.
 * Returns 'dark' if `prefers-color-scheme: dark` matches, otherwise 'light'.
 */
function getSystemTheme(): ResolvedTheme {
  if (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  ) {
    return 'dark'
  }
  return 'light'
}

/**
 * Applies the resolved theme to the <html> element via the data-theme attribute.
 * This is the single point of DOM mutation for theming.
 */
function applyThemeToDocument(resolved: ResolvedTheme): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.setAttribute(DATA_ATTR, resolved)
  // The bar of the browser takes the paper of the page.
  const paper = getComputedStyle(root).getPropertyValue('--paper-bg').trim()
  if (paper) {
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', paper)
  }
}

/**
 * useThemeStore — manages the Cartographic Journal theme.
 *
 * - `currentTheme`: the user's explicit choice ('light' | 'dark' | 'system')
 * - `resolvedTheme`: the theme actually applied (always 'light' or 'dark')
 * - `toggleTheme()`: cycles light → dark → system
 * - Persists choice to localStorage under key `trkip:theme`
 * - Sets `data-theme` attribute on `<html>` for CSS selector targeting
 * - Listens to `prefers-color-scheme` changes when in 'system' mode
 */
export const useThemeStore = defineStore('theme', () => {
  // Initialise from localStorage, falling back to 'system'
  const storedTheme = readStoredTheme()
  const currentTheme = ref<ThemeChoice>(storedTheme ?? 'system')
  const systemThemeSignal = ref<ResolvedTheme>(getSystemTheme())
  const plainLetters = ref(readPlainLetters())

  function setPlainLetters(on: boolean): void {
    plainLetters.value = on
    try {
      if (on) localStorage.setItem(LETTERS_KEY, 'on')
      else localStorage.removeItem(LETTERS_KEY)
    } catch {
      // The choice still works for this visit.
    }
  }

  watchEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.toggleAttribute(
        'data-plain-letters',
        plainLetters.value,
      )
    }
  })

  /** The theme that is actually rendered — resolves 'system' to the OS preference */
  const resolvedTheme = computed<ResolvedTheme>(() => {
    if (currentTheme.value === 'system') {
      return systemThemeSignal.value
    }
    return currentTheme.value
  })

  /**
   * Cycles through the three theme choices in order: light → dark → system.
   * 'system' returns control to the OS preference.
   */
  function toggleTheme(): void {
    const cycle: ThemeChoice[] = ['light', 'dark', 'system']
    const currentIndex = cycle.indexOf(currentTheme.value)
    const nextIndex = (currentIndex + 1) % cycle.length
    setTheme(cycle[nextIndex])
  }

  /**
   * Explicitly sets the theme to a given choice.
   * Persists the choice and updates the document attribute.
   */
  function setTheme(choice: ThemeChoice): void {
    currentTheme.value = choice
    writeStoredTheme(choice)
    applyThemeToDocument(resolvedTheme.value)
  }

  // Apply the resolved theme to the document whenever it changes
  watchEffect(() => {
    applyThemeToDocument(resolvedTheme.value)
  })

  // Listen for OS-level theme changes when the user has chosen 'system'
  if (typeof window !== 'undefined') {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    mediaQuery.addEventListener('change', () => {
      if (currentTheme.value === 'system') {
        systemThemeSignal.value = getSystemTheme()
      }
    })
  }

  return {
    currentTheme,
    plainLetters,
    setPlainLetters,
    resolvedTheme,
    toggleTheme,
    setTheme,
  }
})
