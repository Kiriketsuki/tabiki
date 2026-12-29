import { describe, expect, it } from 'vitest'
import { middleOf, systemWindow } from '../../app/system-window'

const list = (title: string) => `WINDOW MANAGER WINDOWS (dumpsys window windows)
  Window #3 Window{3f1c2ab u0 StatusBar}:
  Window #4 Window{8a7d4e1 u0 ${title}}:
    mOwnerUid=1000 showForAllUsers=true package=android
  Window #5 Window{51f3b90 u0 app.tabiki.test/app.tabiki.shell.MainActivity}:`
const LAUNCHER = 'com.google.android.apps.nexuslauncher'

describe('A window of Android over the app', () => {
  it('waits for another app that froze', () => {
    expect(
      systemWindow(list(`Application Not Responding: ${LAUNCHER}`)),
    ).toEqual({ app: LAUNCHER, button: 'aerr_wait' })
  })

  it('closes the window about another app that ended', () => {
    expect(
      systemWindow(list('Application Error: com.google.android.gms:car')),
    ).toEqual({ app: 'com.google.android.gms:car', button: 'aerr_close' })
  })

  it.each(['app.tabiki', 'app.tabiki.test'])(
    'fails at once for our app %s',
    (app) => {
      expect(() =>
        systemWindow(list(`Application Not Responding: ${app}`)),
      ).toThrow(`Application Not Responding: ${app}`)
      expect(() => systemWindow(list(`Application Error: ${app}`))).toThrow(app)
    },
  )

  it('fails for our app also when another app froze before it', () => {
    const both =
      list(`Application Not Responding: ${LAUNCHER}`) +
      list('Application Error: app.tabiki.test')
    expect(() => systemWindow(both)).toThrow('app.tabiki.test')
  })

  it('leaves a phone without such a window alone', () => {
    expect(systemWindow(list('NavigationBar0'))).toBeUndefined()
  })

  it('finds the middle of the button "Wait"', () => {
    const screen =
      '<node index="1" text="Close app" resource-id="android:id/aerr_close" bounds="[70,1130][1010,1250]" />' +
      '<node index="2" text="Wait" resource-id="android:id/aerr_wait" bounds="[70,1250][1010,1376]" />'
    expect(middleOf(screen, 'aerr_wait')).toEqual([540, 1313])
    expect(middleOf(screen, 'aerr_mute')).toEqual([])
  })
})
