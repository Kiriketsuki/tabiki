import { afterEach, describe, expect, it, vi } from 'vitest'
import { isOnHomeScreen } from '@/app/home-screen'
import { areTripsKept, askToKeepTrips } from '@/shared/db/persistent-storage'
import { cacheKey } from '@/shared/cache-key'
import { isPhoneApp, webAddress } from '@/shared/phone-app'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})
const inPhoneApp = (isNative = true) =>
  vi.stubGlobal('Capacitor', { isNativePlatform: () => isNative })

describe('the phone app', () => {
  it('is not the web app, also when a page has the code of Capacitor', () => {
    expect(isPhoneApp()).toBe(false)
    inPhoneApp(false)
    expect(isPhoneApp()).toBe(false)
    inPhoneApp()
    expect(isPhoneApp()).toBe(true)
  })

  it('recognizes a browser tab without matchMedia', () => {
    vi.stubGlobal('matchMedia', undefined)
    expect(isOnHomeScreen()).toBe(false)
  })

  it('gives no steps for the home screen, where it is already', () => {
    expect(isOnHomeScreen()).toBe(false)
    inPhoneApp()
    expect(isOnHomeScreen()).toBe(true)
  })

  it('never asks a browser to keep the trips', async () => {
    const persist = vi.fn(() => Promise.resolve(false))
    vi.stubGlobal('navigator', {
      storage: { persist },
      userAgent: 'Firefox/162',
    })
    inPhoneApp()
    expect(await areTripsKept()).toBe(true)
    expect(await askToKeepTrips()).toBe(true)
    expect(persist).not.toHaveBeenCalled()
  })

  it('works without a signal from the start, and says nothing about it', async () => {
    inPhoneApp()
    const { appCopy, appCopyIsNew, watchAppCopy } =
      await import('@/app/app-copy')
    await watchAppCopy({ ready: new Promise(() => undefined) } as never)
    expect(appCopy.value).toBe('saved')
    expect(appCopyIsNew.value).toBe(false)
  })

  it('sends a link that another phone can open', () => {
    vi.stubGlobal('window', {
      location: new URL('https://tabiki.app/settings'),
    })
    expect(webAddress()).toBe('https://tabiki.app')
    vi.stubGlobal('window', { location: new URL('https://localhost/') })
    inPhoneApp()
    expect(webAddress()).toMatch(/^https:\/\/tabiki\./)
  })

  it.each([
    ['https://tabiki.app/trips', 'https://tabiki.app/__map/1'],
    ['http://127.0.0.1:4173/', 'http://127.0.0.1:4173/__map/1'],
    ['capacitor://localhost/', 'https://tabiki.invalid/__map/1'],
  ])('keeps a file under a web address on %s', (page, key) => {
    vi.stubGlobal('location', new URL(page))
    expect(cacheKey('/__map/1')).toBe(key)
  })

  it('needs no code of Capacitor in the web app', async () => {
    vi.doMock('@capacitor/core', () => {
      throw new Error('The web app loads Capacitor.')
    })
    const { attachmentStore, browserFiles } =
      await import('@/domains/booking/services/attachment-store')
    expect(await attachmentStore()).toBe(browserFiles)
    vi.doUnmock('@capacitor/core')
  })
})
