/** Temporary evidence for the Owner. The phone has both installed apps. */
import { setTimeout as wait } from 'node:timers/promises'
import type { AndroidDevice } from '@playwright/test'
import { adb, expect, openApp, startFlightMode } from './android-phone'

const input = (...args: (string | number)[]) =>
  adb('input', ...args.map(String))

async function picture(phone: AndroidDevice, name: string) {
  await wait(4000)
  await phone.screenshot({ path: 'app-check/' + name + '.png' })
}

async function licences(phone: AndroidDevice, id: string) {
  await startFlightMode()
  const page = await openApp(phone, id)
  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(
    page.getByText('No signal. Tabiki saves everything on this device.'),
  ).toBeVisible()
  const link = page.getByRole('link', { name: 'Open source licences' })
  await link.scrollIntoViewIfNeeded()
  await picture(phone, 'phone-settings')
  await link.click()
  const rows = page.locator('summary')
  await expect(rows.filter({ hasText: '@vue/runtime-dom' })).toHaveCount(1)
  await expect(rows.filter({ hasText: '@capacitor/android' })).toHaveCount(1)
  console.log('Phone licence rows', await rows.count())
  await picture(phone, 'phone-licences')
  const find = page.getByRole('searchbox')
  const show = async (term: string, text: string, name: string) => {
    await find.fill(term)
    await page.evaluate('document.activeElement.blur()')
    await wait(2000)
    await expect(rows).toHaveCount(1)
    await rows.click()
    await expect(page.locator('details p')).toContainText(text)
    await picture(phone, name)
  }
  await show('3.50.1', 'The authors of SQLite', 'phone-sqlite')
  await show('@capacitor/android', 'Ivan Pusic', 'phone-capacitor')
  await page.getByRole('button', { name: 'Back to Settings' }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  console.log('OK  Both sets of licence terms open without a signal')
}

async function screen() {
  for (let i = 0; i < 3; i++) {
    const file = '/sdcard/launcher-' + Date.now() + '.xml'
    try {
      adb('uiautomator', 'dump', file)
      return adb('cat', file)
    } catch {
      await wait(1500)
    }
  }
  return ''
}

function icon(xml: string, label: string) {
  const node = xml.split('<node ').find((row) => row.includes('text="' + label + '"') ||
    row.includes('content-desc="' + label + '"'))
  const box = /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(node ?? '')
  if (!box) return
  const [, x, y, right, bottom] = box.map(Number)
  return [Math.floor((x + right) / 2), Math.floor((y + bottom) / 2)]
}

async function home() {
  input('keyevent', 'KEYCODE_HOME')
  await wait(2400)
  input('keyevent', 'KEYCODE_HOME')
  await wait(2000)
  return screen()
}

async function launcher(phone: AndroidDevice) {
  let xml = await home()
  console.log('Launcher', /package="([^"]+)"/.exec(xml)?.[1])
  if (icon(xml, 'Tabiki')) {
    await picture(phone, 'phone-home')
    return
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    input('swipe', 550, 1820, 550, 350, 480)
    await wait(2700)
    let from: number[] | undefined
    for (let n = 0; n < 4; n++) {
      xml = await screen()
      from = icon(xml, 'Tabiki')
      if (from) break
      input('swipe', 540, 1650, 540, 600, 600)
      await wait(1800)
    }
    await picture(phone, 'launcher-apps-' + attempt)
    if (from) {
      const target = [[420, 1030], [540, 850], [400, 1250]][attempt]
      console.log('Launcher drag', from, target)
      input('draganddrop', ...from, ...target, 1650 + 500 * attempt)
      await picture(phone, 'launcher-drop-' + attempt)
    }
    xml = await home()
    if (icon(xml, 'Tabiki')) {
      await picture(phone, 'phone-home')
      console.log('OK  Tabiki is on the home screen')
      return
    }
  }
  await picture(phone, 'home-after-drag')
  throw new Error('The launcher did not show Tabiki on the home screen.')
}

export async function takePictures(phone: AndroidDevice, id: string) {
  try {
    await licences(phone, id)
  } catch (error) {
    await picture(phone, 'licence-fault')
    throw error
  } finally {
    await launcher(phone)
  }
}
