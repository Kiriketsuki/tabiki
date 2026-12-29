import type { AndroidDevice } from '@playwright/test'
import { adb, START_LIMIT } from './android-phone'

const FILES = /.*documentsui/
const field = { pkg: FILES, clazz: 'android.widget.EditText' }
const limit = { timeout: START_LIMIT }

async function shows(phone: AndroidDevice, text: string) {
  try {
    await phone.wait({ pkg: FILES, text }, { timeout: 3000 })
    return true
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') return false
    throw error
  }
}

/** These buttons belong to Android and do not appear in the web page. */
export async function chooseDownloads(
  phone: AndroidDevice,
  title: 'Save to' | 'Open from' = 'Save to',
) {
  if (await shows(phone, 'Downloads')) return
  // Playwright passes only the pattern to Android, without JavaScript flags.
  await phone.tap(
    { pkg: FILES, desc: /Show roots|Open navigation drawer/ },
    limit,
  )
  const drawer = { pkg: FILES, text: title }
  await phone.wait(drawer, limit)
  for (let attempt = 1; ; attempt++) {
    try {
      await phone.tap({ pkg: FILES, text: 'Downloads' }, limit)
      break
    } catch (error) {
      // Files can replace the row while the drawer opens. Never repeat Save.
      if (
        attempt >= 3 ||
        !(error instanceof Error) ||
        !error.message.includes('StaleObjectException')
      )
        throw error
      if (!(await shows(phone, drawer.text))) break
    }
  }
  await phone.wait(drawer, { state: 'gone', ...limit })
}

export async function newDocument(phone: AndroidDevice, name: RegExp) {
  await phone.wait({ ...field, text: name }, limit)
}

export async function saveDocument(phone: AndroidDevice) {
  await phone.tap(
    { pkg: FILES, text: /^(Save|SAVE|save)$/, enabled: true },
    limit,
  )
  await phone.wait(field, { state: 'gone', ...limit })
}

export async function cancelDocument(phone: AndroidDevice) {
  adb('input', 'keyevent', 'KEYCODE_BACK')
  try {
    await phone.wait(field, { state: 'gone', timeout: 3000 })
  } catch {
    // When the keyboard opens, the first Back closes only the keyboard.
    await phone.wait(field, limit)
    adb('input', 'keyevent', 'KEYCODE_BACK')
    await phone.wait(field, { state: 'gone', ...limit })
  }
}
