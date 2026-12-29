import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { stubLocalStorage } from '@test/helpers/fake-local-storage'

const calls = vi.hoisted(() => ({
  style: vi.fn(() => Promise.resolve()),
  color: vi.fn(() => Promise.resolve()),
  platform: { name: 'android' },
}))
vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: () => calls.platform.name },
  registerPlugin: () => ({ set: calls.color }),
  SystemBars: { setStyle: calls.style },
  SystemBarsStyle: { Dark: 'DARK', Light: 'LIGHT' },
}))

/** jsdom paints nothing, so this pen gives back one colour. */
class Canvas {
  getContext() {
    return {
      fillStyle: '',
      fillRect: () => undefined,
      getImageData: () => ({ data: [245, 9, 224, 255] }),
    }
  }
}

async function start(platform: string) {
  calls.platform.name = platform
  stubLocalStorage()
  vi.stubGlobal('OffscreenCanvas', Canvas)
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => undefined,
  }))
  setActivePinia(createPinia())
  const { keepBarsReadable } = await import('@/app/phone-bars')
  const { useThemeStore } = await import('@/shared/theme/useThemeStore')
  keepBarsReadable()
  return useThemeStore()
}

describe('The bars of the phone', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    vi.clearAllMocks()
    document.documentElement.style.removeProperty('font-size')
  })

  it('follow the day and the night edition of the app', async () => {
    const theme = await start('android')
    await vi.waitFor(() =>
      expect(calls.color).toHaveBeenCalledWith({ color: '#f509e0' }),
    )
    expect(calls.style).toHaveBeenLastCalledWith({ style: 'LIGHT' })
    theme.setTheme('dark')
    await nextTick()
    await vi.waitFor(() => expect(calls.color).toHaveBeenCalledTimes(2))
    expect(calls.style).toHaveBeenLastCalledWith({ style: 'DARK' })
  })

  it('leave the colour to the page of an iPhone', async () => {
    await start('ios')
    await vi.waitFor(() => expect(calls.style).toHaveBeenCalled())
    await nextTick()
    expect(calls.color).not.toHaveBeenCalled()
  })

  it('reads the first size even when the phone cannot report a change', async () => {
    vi.stubGlobal('CSS', { supports: () => true })
    vi.stubGlobal('ResizeObserver', undefined)
    vi.spyOn(
      HTMLSpanElement.prototype,
      'getBoundingClientRect',
    ).mockReturnValue(new DOMRect(0, 0, 34, 0))
    await start('ios')
    expect(document.documentElement.style.fontSize).toBe('200%')
    expect(document.querySelector('.paper-system-size')).toBeNull()
    await vi.waitFor(() => expect(calls.style).toHaveBeenCalled())
  })

  it('follows a change of text size on the iPhone only', async () => {
    let size = 34
    let resize = () => {}
    let ruler: Element | undefined
    vi.stubGlobal('CSS', { supports: () => true })
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resize = callback
        }
        observe(element: Element) {
          ruler = element
        }
      },
    )
    vi.spyOn(
      HTMLSpanElement.prototype,
      'getBoundingClientRect',
    ).mockImplementation(() => new DOMRect(0, 0, size, 0))
    const style = document.documentElement.style
    await start('android')
    expect(style.fontSize).toBe('')
    await start('ios')
    expect(style.fontSize).toBe('200%')
    size = 17
    resize()
    expect(style.fontSize).toBe('')
    ruler?.remove()
  })
})
