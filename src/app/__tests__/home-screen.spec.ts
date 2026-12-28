import { describe, expect, it } from 'vitest'
import { homeScreenSteps, isSafariOnPhone } from '../home-screen'

const steps = (userAgent: string, maxTouchPoints = 5) =>
  homeScreenSteps({ userAgent, maxTouchPoints }).join(' ')

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1'

describe('the way to the home screen', () => {
  it('names the menu of Firefox on Android', () => {
    expect(
      steps(
        'Mozilla/5.0 (Android 16; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0',
      ),
    ).toContain('Add app to Home screen')
  })

  it('names the share menu of Safari on an iPhone', () => {
    const words = steps(IPHONE)
    // Safari 26 hides both behind another button.
    for (const name of ['Share', 'the three dots', 'View More'])
      expect(words).toContain(name)
    // The app and Safari keep separate trips.
    expect(words).toContain('starts without your trips')
    expect(steps(IPHONE)).toContain('Add to Home Screen')
  })

  it.each([
    [
      'Chrome on Android, which has a button',
      'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
    ],
    [
      'Chrome on an iPhone, which has another menu',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0.0.0 Mobile/15E148 Safari/604.1',
    ],
    [
      'Firefox on a computer',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:162.0) Gecko/20100101 Firefox/162.0',
    ],
  ])('says nothing in %s', (_name, userAgent) => {
    expect(steps(userAgent, 0)).toBe('')
  })
})

describe('Safari on a phone', () => {
  const page = (
    rest: string,
    device = 'iPhone; CPU iPhone OS 18_6 like Mac OS X',
  ) =>
    `Mozilla/5.0 (${device}) AppleWebKit/605.1.15 (KHTML, like Gecko) ${rest}`

  it.each([
    ['an iPhone', page('Version/26.0 Mobile/15E148 Safari/604.1'), 5],
    [
      'an iPad, which calls itself a Mac',
      page('Version/26.0 Safari/605.1.15', 'Macintosh; Intel Mac OS X 10_15_7'),
      5,
    ],
  ])('is Safari on %s', (_name, userAgent, maxTouchPoints) => {
    expect(isSafariOnPhone({ userAgent, maxTouchPoints })).toBe(true)
  })

  it.each([
    ['Chrome', page('CriOS/143.0.0.0 Mobile/15E148 Safari/604.1'), 5],
    ['Firefox', page('FxiOS/146.0 Mobile/15E148 Safari/605.1.15'), 5],
    ['Edge', page('Version/18.0 EdgiOS/143.0 Mobile/15E148 Safari/604.1'), 5],
    ['a page inside another app', page('Mobile/15E148'), 5],
    [
      'Safari on a Mac',
      page('Version/26.0 Safari/605.1.15', 'Macintosh; Intel Mac OS X 10_15_7'),
      0,
    ],
  ])('is not %s', (_name, userAgent, maxTouchPoints) => {
    expect(isSafariOnPhone({ userAgent, maxTouchPoints })).toBe(false)
  })
})
