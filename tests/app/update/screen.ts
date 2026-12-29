/** The signed app has no web view debugger. Read Android's own words instead. */
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { adb, START_LIMIT } from '../android-phone'
import { point } from './check'

export function picture(name: string) {
  writeFileSync(
    `app-check/update-${name}.png`,
    execFileSync('adb', ['exec-out', 'screencap', '-p'], {
      maxBuffer: 50_000_000,
    }),
  )
}

function screen() {
  // A failed dump can leave the words from the previous step.
  const path = `/sdcard/tabiki-update-${Date.now()}.xml`
  try {
    adb('uiautomator', 'dump', path)
    return adb('cat', path)
  } catch {
    // Android refuses a dump while a window moves.
    return ''
  } finally {
    adb('rm', '-f', path)
  }
}

export async function see(label: RegExp, limit = START_LIMIT) {
  const end = Date.now() + limit
  do {
    const hit = point(screen(), label)
    if (hit) return hit
    await wait(600)
  } while (Date.now() < end)
  throw new Error(`Android did not show ${label}.`)
}

export async function tap(label: RegExp) {
  const [x, y] = await see(label)
  adb('input', 'tap', String(x), String(y))
  await wait(1200)
}

/** A stop can start under the bar at the bottom of the page. */
export async function findStop(label: RegExp) {
  const size = [...adb('wm', 'size').matchAll(/(\d+)x(\d+)/g)].at(-1)
  if (!size) throw new Error('Android did not give the size of the screen.')
  const x = String(Math.floor(Number(size[1]) / 2))
  const height = Number(size[2])
  for (let turn = 0; turn < 4; turn++) {
    const hit = point(screen(), label)
    if (hit && hit[1] < height * 0.89) return
    const y = (part: number) => String(Math.floor(height * part))
    adb('input', 'swipe', x, y(0.78), x, y(0.56), '450')
    await wait(800)
  }
  throw new Error(`Android did not show the stop ${label}.`)
}

export const SAMPLE = /Portugal Sample .*Europe/

/** Android shows either Recent or Downloads on a new phone. */
export async function chooseBackup() {
  const name = /^update-trip(\.zip)?$/
  await tap(/^Open the backup$/)
  try {
    await see(name, 8000)
  } catch {
    await tap(/Show roots|Open navigation drawer/)
    await tap(/^Downloads$/)
  }
  await tap(name)
  await see(/All numbers are equal/)
  // Trips is also the first row of this table. Only Done closes it.
  await tap(/^Done$/)
  await see(SAMPLE)
}
