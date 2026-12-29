/**
 * Takes the pictures of the virtual phone. When an app freezes or ends, Android puts a
 * window of its own over the app that we test.
 */
import type { AndroidDevice } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { adb } from './android-phone'
import { middleOf, systemWindow, type SystemWindow } from './system-window'

const TRIES = 5
const WINDOW_MS = 1500

type Camera = Pick<AndroidDevice, 'screenshot'>

/** Takes pictures without Playwright, for a test that uses only adb. */
export const adbCamera: Camera = {
  screenshot({ path } = {}) {
    const picture = execFileSync('adb', ['exec-out', 'screencap', '-p'], {
      maxBuffer: 50_000_000,
    })
    if (path) writeFileSync(path, picture)
    return Promise.resolve(picture)
  },
}

const findWindow = () => systemWindow(adb('dumpsys', 'window', 'windows'))

/**
 * Our app can freeze between the last look and the tap. The log names it then. This look
 * comes only after a window, so it does not find each older fault.
 */
function expectNoFrozenTabiki(): void {
  const fault = adb(
    "logcat -d | grep -E 'ANR in (Window[{][0-9a-f]+ u0 )?app[.]tabiki' || true",
  ).trim()
  if (fault)
    throw new Error(`Android says that our app froze. ${fault.split('\n')[0]}`)
}

async function takeAway({ app, button }: SystemWindow): Promise<void> {
  const screen = adb(
    'uiautomator dump /sdcard/window.xml > /dev/null && cat /sdcard/window.xml; rm -f /sdcard/window.xml',
  )
  const [x, y] = middleOf(screen, button)
  // The look at the screen takes some seconds. A window about our app can come meanwhile,
  // and it has the same buttons.
  const now = findWindow()
  if (
    x !== undefined &&
    y !== undefined &&
    now?.app === app &&
    now.button === button
  ) {
    console.log(`Android shows a window about ${app}. The test taps ${button}.`)
    adb('input', 'tap', String(x), String(y))
  }
  await wait(WINDOW_MS)
  expectNoFrozenTabiki()
}

/**
 * Takes a picture without a window of Android. It fails when Android says that our own app
 * froze or ended. A window can come at each moment, so it looks again after the picture.
 */
export async function takePicture(
  phone: Camera,
  path?: string,
): Promise<Buffer> {
  for (let left = TRIES; left > 0; left--) {
    const before = findWindow()
    if (before) {
      await takeAway(before)
      continue
    }
    const picture = await phone.screenshot({ path })
    if (!findWindow()) return picture
  }
  throw new Error('A window of Android stays over the app.')
}
