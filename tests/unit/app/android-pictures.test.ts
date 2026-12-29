import { beforeEach, describe, expect, it, vi } from 'vitest'
import { takePicture } from '../../app/android-windows'

const phone = vi.hoisted(() => ({
  /** What Android names at each look, and the last one stays. */
  windows: [] as string[],
  log: '',
  taps: [] as string[],
  adb: vi.fn(),
}))
vi.mock('../../app/android-phone', () => ({ adb: phone.adb }))
vi.mock('node:timers/promises', () => {
  const timers = { setTimeout: () => Promise.resolve() }
  return { ...timers, default: timers }
})

const LAUNCHER = 'com.google.android.apps.nexuslauncher'
const frozen = (app: string) => `Application Not Responding: ${app}`
const SCREEN =
  '<node text="Wait" resource-id="android:id/aerr_wait" bounds="[70,1250][1010,1376]" />'
const picture = Buffer.from('png')
const camera = { screenshot: vi.fn(() => Promise.resolve(picture)) }

describe('A picture of the virtual phone', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'log').mockImplementation(() => undefined)
    phone.windows = ['StatusBar']
    phone.log = ''
    phone.taps = []
    phone.adb.mockImplementation((...args: string[]) => {
      const command = args.join(' ')
      if (command.startsWith('dumpsys')) {
        const title =
          phone.windows.length > 1 ? phone.windows.shift() : phone.windows[0]
        return `Window #1 Window{8a7d4e1 u0 ${title}}:`
      }
      if (command.startsWith('uiautomator')) return SCREEN
      if (command.startsWith('logcat')) return phone.log
      phone.taps.push(command)
      return ''
    })
  })

  it('comes at once without a window of Android', async () => {
    await expect(takePicture(camera, 'a.png')).resolves.toBe(picture)
    expect(camera.screenshot).toHaveBeenCalledExactlyOnceWith({ path: 'a.png' })
    expect(phone.taps).toEqual([])
  })

  it('comes after a tap on "Wait" for another app', async () => {
    phone.windows = [frozen(LAUNCHER), frozen(LAUNCHER), 'StatusBar']
    await expect(takePicture(camera)).resolves.toBe(picture)
    expect(phone.taps).toEqual(['input tap 540 1313'])
  })

  it('fails without a tap when Tabiki freezes before the tap', async () => {
    phone.windows = [frozen(LAUNCHER), frozen('app.tabiki.test'), 'StatusBar']
    await expect(takePicture(camera)).rejects.toThrow('app.tabiki.test')
    expect(phone.taps).toEqual([])
    expect(camera.screenshot).not.toHaveBeenCalled()
  })

  it('leaves a window alone that changed before the tap', async () => {
    const other = 'Application Error: com.google.android.gms'
    phone.windows = [frozen(LAUNCHER), other, 'StatusBar']
    await expect(takePicture(camera)).resolves.toBe(picture)
    expect(phone.taps).toEqual([])
  })

  it('fails when the log names Tabiki after the tap', async () => {
    phone.windows = [frozen(LAUNCHER), frozen(LAUNCHER), 'StatusBar']
    phone.log =
      '12-29 00:10:06.167 I/WindowManager(  569): ANR in Window{3cd649d u0 app.tabiki.test/app.tabiki.shell.MainActivity}.\n'
    await expect(takePicture(camera)).rejects.toThrow('our app froze')
  })

  it('is no picture when a window comes during it', async () => {
    phone.windows = ['StatusBar', frozen('app.tabiki'), 'StatusBar']
    await expect(takePicture(camera)).rejects.toThrow('app.tabiki')
  })

  it('gives up when a window never goes', async () => {
    phone.windows = [frozen(LAUNCHER)]
    await expect(takePicture(camera)).rejects.toThrow('stays over the app')
  })
})
