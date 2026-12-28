import { afterEach, describe, expect, it, vi } from 'vitest'
import { browserAddress, phoneOfAppWindow } from '../app-window'
import { homeScreenSteps, isSafariOnPhone } from '../home-screen'

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/22G86 Safari/604.1'
const ANDROID =
  'Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36'
const WEBVIEW = ANDROID.replace('; K)', '; K; wv)')
const COMPUTER =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'
const LINK = 'https://trips.example/s#made-up_Secret-0123'

const inTelegram = () => vi.stubGlobal('TelegramWebviewProxy', {})
const phoneOf = (userAgent: string, maxTouchPoints = 5) =>
  phoneOfAppWindow({ userAgent, maxTouchPoints })

afterEach(() => vi.unstubAllGlobals())

describe('a window inside another app', () => {
  it('is Telegram, which calls itself Safari or Chrome', () => {
    inTelegram()
    expect(phoneOf(IPHONE)).toBe('iphone')
    expect(phoneOf(ANDROID)).toBe('android')
    expect(phoneOf(COMPUTER, 0)).toBeNull()
  })

  it('is each window on Android that says so', () => {
    expect(phoneOf(WEBVIEW)).toBe('android')
  })

  it('is a plain window on an iPhone, which has no service worker', () => {
    const plain = IPHONE.replace(/Version\/\S+ /, '').replace(/ Safari.*/, '')
    vi.stubGlobal('isSecureContext', true)
    expect(phoneOf(plain)).toBe('iphone')
    // A browser with a worker missing for another reason still names itself.
    expect(phoneOf(IPHONE)).toBeNull()

    // An app on the home screen does not name Safari either.
    vi.stubGlobal('navigator', { serviceWorker: {} })
    expect(phoneOf(plain)).toBeNull()
  })

  it.each([
    ['Safari', IPHONE],
    ['Chrome', ANDROID],
    ['a computer', COMPUTER],
  ])('is not %s', (_name, userAgent) => {
    expect(phoneOf(userAgent)).toBeNull()
  })

  it('is not the Android app of Tabiki', () => {
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true })
    expect(phoneOf(WEBVIEW)).toBeNull()
  })

  it('gets no steps for the share menu of Safari', () => {
    const browser = { userAgent: IPHONE, maxTouchPoints: 5 }
    expect(isSafariOnPhone(browser)).toBe(true)
    inTelegram()
    expect(isSafariOnPhone(browser)).toBe(false)
    expect(homeScreenSteps(browser)).toEqual([])
  })
})

describe('the address that opens the browser', () => {
  it('only adds the name of Safari on an iPhone', () => {
    inTelegram()
    expect(browserAddress(LINK, 'iphone')).toBe(`x-safari-${LINK}`)
  })

  it('gives Android the whole link with its secret', () => {
    inTelegram()
    const address = new URL(browserAddress(LINK, 'android')!).href
    // Android reads it like this in Intent.parseUri.
    const cut = address.lastIndexOf('#')
    expect(address.slice(cut)).toBe('#Intent;scheme=https;end')
    expect(address.slice(0, cut).replace(/^intent/, 'https')).toBe(LINK)
  })

  it('is missing in an app that can answer with an error page', () => {
    expect(browserAddress(LINK, 'android')).toBeNull()
  })
})
