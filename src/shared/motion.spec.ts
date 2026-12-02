import { afterEach, describe, expect, it, vi } from 'vitest'
import { cameraDuration } from './motion'

describe('camera motion', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    document.documentElement.style.removeProperty('--motion-camera-travel')
    document.documentElement.style.removeProperty('--motion-camera-orient')
  })

  it('reads the current system preference on each camera action', () => {
    document.documentElement.style.setProperty(
      '--motion-camera-travel',
      '480ms',
    )
    document.documentElement.style.setProperty(
      '--motion-camera-orient',
      '240ms',
    )
    const media = { matches: false }
    const matchMedia = vi.fn(() => media)
    vi.stubGlobal('matchMedia', matchMedia)
    expect(cameraDuration('travel')).toBeGreaterThan(cameraDuration('orient'))
    media.matches = true
    expect(cameraDuration('travel')).toBe(0)
    expect(cameraDuration('orient')).toBe(0)
    expect(matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)')
  })
})
