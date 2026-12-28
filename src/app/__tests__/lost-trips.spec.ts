import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { browserThatForgets } from '../lost-trips'

const APPLE = 'AppleWebKit/605.1.15 (KHTML, like Gecko)'
const iPhone = (system: string, rest: string) =>
  `Mozilla/5.0 (iPhone; CPU iPhone OS ${system} like Mac OS X) ${APPLE} ${rest}`
const mac = (rest: string) =>
  `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${APPLE} ${rest}`

const SAFARI_16 = iPhone('16_4', 'Version/16.4 Mobile/15E148 Safari/604.1')
const SAFARI_26 = iPhone('18_6', 'Version/26.0 Mobile/15E148 Safari/604.1')

describe('a browser that deletes the trips after some weeks', () => {
  const persisted = vi.fn()
  const asks = (userAgent: string, maxTouchPoints = 5) =>
    browserThatForgets({ userAgent, maxTouchPoints })

  beforeEach(() => {
    persisted.mockReset().mockResolvedValue(false)
    vi.stubGlobal('navigator', { storage: { persisted } })
  })
  afterEach(() => vi.unstubAllGlobals())

  it.each([
    ['Safari on an iPhone', SAFARI_26, 5, 'Safari'],
    ['Safari on an iPad', mac('Version/26.0 Safari/605.1.15'), 5, 'Safari'],
    ['Safari on a Mac', mac('Version/26.0 Safari/605.1.15'), 0, 'Safari'],
    [
      'Chrome on an iPhone',
      iPhone('18_6', 'CriOS/143.0.0.0 Mobile/15E148 Safari/604.1'),
      5,
      'This browser',
    ],
    [
      'Firefox on an iPhone',
      iPhone('18_6', 'FxiOS/162.0 Mobile/15E148 Safari/605.1.15'),
      5,
      'This browser',
    ],
    ['Chrome on a Mac', mac('Chrome/143.0.0.0 Safari/537.36'), 0, null],
    [
      'Chrome on Android',
      'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
      5,
      null,
    ],
    [
      'Firefox on Android',
      'Mozilla/5.0 (Android 16; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0',
      5,
      null,
    ],
  ])('knows %s', async (_name, userAgent, touchPoints, answer) => {
    expect(await asks(userAgent, touchPoints)).toBe(answer)
  })

  it('believes a promise of Safari only from version 17 on', async () => {
    persisted.mockResolvedValue(true)
    expect(await asks(SAFARI_26)).toBeNull()
    expect(await asks(iPhone('17_0', 'Version/17.0 Safari/604.1'))).toBeNull()
    expect(await asks(SAFARI_16)).toBe('Safari')
  })

  it('says nothing on the home screen', async () => {
    vi.stubGlobal('navigator', { storage: { persisted }, standalone: true })
    expect(await asks(SAFARI_16)).toBeNull()
  })
})
