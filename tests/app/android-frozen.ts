/**
 * Freezes the start screen of Android and then Tabiki, so that Android shows its own
 * window about each. The helper for the pictures must know both:
 * npx tsx tests/app/android-frozen.ts
 */
import { mkdirSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import {
  adb,
  APP,
  connect,
  expect,
  ignoreClosedConnections,
  openApp,
} from './android-phone'
import { answerOf, becomeRoot } from './android-root'
import { takePicture } from './android-windows'

const OUT = 'app-check'
/** Android waits 5 seconds for an answer to a tap. */
const WINDOW_LIMIT = 60_000
const NOT_RESPONDING = 'Application Not Responding'

const windows = () => adb('dumpsys', 'window', 'windows')

/**
 * Stops a process without an end. It then gives no answer to a tap. A second tap could hit
 * the new window of Android.
 */
async function freeze(app: string): Promise<void> {
  adb(`kill -STOP $(pidof ${app})`)
  adb('input', 'tap', '540', '1200')
  await expect
    .poll(windows, { timeout: WINDOW_LIMIT })
    .toContain(`${NOT_RESPONDING}: ${app}`)
}

const wake = (app: string) => answerOf(`kill -CONT $(pidof ${app})`)

mkdirSync(OUT, { recursive: true })
ignoreClosedConnections()
await becomeRoot()
const phone = await connect()
const hidden = answerOf('settings', 'get', 'global', 'hide_error_dialogs')
adb('settings', 'put', 'global', 'hide_error_dialogs', '0')
const launcher = answerOf(
  'cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME | tail -1 | cut -d/ -f1',
)

try {
  expect(launcher).toMatch(/^[\w.]+$/)
  await openApp(phone)
  adb('input', 'keyevent', 'KEYCODE_HOME')
  await wait(2000)
  await freeze(launcher)
  await openApp(phone)
  expect(windows()).toContain(NOT_RESPONDING)
  await phone.screenshot({ path: `${OUT}/window-of-android.png` })
  await takePicture(phone, `${OUT}/window-is-gone.png`)
  wake(launcher)
  console.log(`OK  The picture shows Tabiki, although ${launcher} froze`)

  await freeze(APP)
  await expect(takePicture(phone)).rejects.toThrow(`${NOT_RESPONDING}: ${APP}`)
  console.log('OK  A picture fails when Tabiki itself froze')
} catch (error) {
  await phone
    .screenshot({ path: `${OUT}/frozen-fault.png` })
    .catch(() => undefined)
  throw error
} finally {
  wake(launcher)
  wake(APP)
  adb(
    'settings',
    'put',
    'global',
    'hide_error_dialogs',
    hidden === '1' ? '1' : '0',
  )
  await phone.close().catch(() => undefined)
}
