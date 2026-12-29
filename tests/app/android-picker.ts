import type { AndroidDevice, AndroidSelector } from '@playwright/test'
import { adb, APP, START_LIMIT } from './android-phone'

const FILES = /.*documentsui/
const field = { pkg: FILES, clazz: 'android.widget.EditText' }
const roots = { pkg: FILES, desc: /Show roots|Open navigation drawer/ }
const tabiki = { pkg: APP }
const limit = { timeout: START_LIMIT }

// The Android driver looks for a visible item even when asked to wait for it to go.
async function shows(phone: AndroidDevice, item: AndroidSelector) {
  try {
    await phone.wait(item, { timeout: 3000 })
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
  if (await shows(phone, { pkg: FILES, text: 'Downloads' })) return
  await phone.tap(roots, limit)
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
      if (!(await shows(phone, drawer))) break
    }
  }
  await phone.wait(roots, limit)
}

/** Android can show the last folder, Downloads or another provider. */
export async function openDocument(
  phone: AndroidDevice,
  folder: string,
  name: string,
  picture: () => Promise<unknown>,
) {
  const file = { pkg: FILES, text: name }
  if (!(await shows(phone, file))) {
    const directory = { pkg: FILES, text: folder }
    if (!(await shows(phone, directory)))
      await chooseDownloads(phone, 'Open from')
    await phone.tap(directory, limit)
    await phone.wait(file, limit)
  }
  await picture()
  const enabled = { ...file, enabled: true }
  if (!(await shows(phone, enabled)))
    throw new Error('Android Files disabled ' + name)
  await phone.tap(enabled, limit)
  await phone.wait(tabiki, limit)
}

export async function newDocument(phone: AndroidDevice, name: RegExp) {
  await phone.wait({ ...field, text: name }, limit)
}

export async function saveDocument(phone: AndroidDevice) {
  await phone.tap(
    { pkg: FILES, text: /^(Save|SAVE|save)$/, enabled: true },
    limit,
  )
  await phone.wait(tabiki, limit)
}

export async function cancelDocument(phone: AndroidDevice) {
  adb('input', 'keyevent', 'KEYCODE_BACK')
  // The first Back can close the keyboard. Never send another Back into Tabiki.
  if (await shows(phone, tabiki)) return
  if (await shows(phone, { pkg: FILES }))
    adb('input', 'keyevent', 'KEYCODE_BACK')
  await phone.wait(tabiki, limit)
}
