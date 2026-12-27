import { describe, expect, it } from 'vitest'
import { homeScreenHelp } from '../home-screen'

const steps = (userAgent: string, maxTouchPoints = 5) => {
  const help = homeScreenHelp({ userAgent, maxTouchPoints })
  return help ? [help.before ?? '', ...help.steps].join(' ') : ''
}

describe('the way to the home screen', () => {
  it('names the menu of Firefox on Android', () => {
    expect(
      steps(
        'Mozilla/5.0 (Android 16; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0',
      ),
    ).toContain('Add app to Home screen')
  })

  it('names both ways to the share menu of Safari, and the empty app', () => {
    const text = steps(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
    )
    expect(text).toContain('three dots')
    expect(text).toContain('Add to Home Screen')
    expect(text).toContain('Save a backup first')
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
