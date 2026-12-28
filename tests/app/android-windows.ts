/**
 * Takes the pictures of the virtual phone. When an app freezes or ends, Android puts a
 * window of its own over the app that we test.
 */
import type { AndroidDevice } from '@playwright/test'
import { setTimeout as wait } from 'node:timers/promises'
import { adb } from './android-phone'
import { middleOf, systemWindow, type SystemWindow } from './system-window'

const TRIES = 5
const WINDOW_MS = 1500

const findWindow = () => systemWindow(adb('dumpsys', 'window', 'windows'))

async function takeAway({ app, button }: SystemWindow): Promise<void> {
  console.log(`Android shows a window about ${app}. The test taps ${button}.`)
  const screen = adb(
    'uiautomator dump /sdcard/window.xml > /dev/null && cat /sdcard/window.xml; rm -f /sdcard/window.xml',
  )
  const [x, y] = middleOf(screen, button)
  if (x !== undefined && y !== undefined)
    adb('input', 'tap', String(x), String(y))
  await wait(WINDOW_MS)
}

/**
 * Takes a picture without a window of Android. It fails when Android says that our own app
 * froze or ended. A window can come at each moment, so it looks again after the picture.
 */
export async function takePicture(
  phone: Pick<AndroidDevice, 'screenshot'>,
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
