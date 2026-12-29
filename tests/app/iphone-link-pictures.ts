import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import type { Audit } from './links/audit'

/** Only these fixed words can reach the job log. A system error can contain a path. */
type Step =
  | 'opening Settings'
  | 'listing app switcher files'
  | 'reading an app switcher file'
  | 'checking an app switcher file'
  | 'finding app switcher files'
  | 'reading the link cover'
  | 'drawing the link cover'

export class PictureFailure extends Error {
  constructor(readonly step: Step) {
    super(step)
  }
}

/** A phone can have either folder. Each visit must find evidence of its own. */
export async function checkSwitcher(
  library: string,
  openSettings: () => Promise<unknown>,
  audit: Pick<Audit, 'inspect'>,
) {
  let step: Step = 'opening Settings'
  let count = 0
  let found = false
  function scan(folder: string) {
    step = 'listing app switcher files'
    for (const file of readdirSync(folder, { withFileTypes: true })) {
      if (
        folder === library &&
        !['SplashBoard', 'Saved Application State'].includes(file.name)
      )
        continue
      const path = join(folder, file.name)
      if (file.isDirectory()) {
        scan(path)
        continue
      }
      step = 'reading an app switcher file'
      if (folder === library || !file.isFile()) throw new Error()
      const bytes = readFileSync(path)
      step = 'checking an app switcher file'
      audit.inspect('app switcher', bytes)
      found ||= bytes.length > 0
      count++
    }
  }

  try {
    await openSettings()
    await wait(2000)
    scan(library)
    step = 'finding app switcher files'
    if (!found) throw new Error()
    return count
  } catch {
    throw new PictureFailure(step)
  }
}

/** The simulator can still show a white page after WebKit finds the button.
 * Look for contrast in the message and the controls, away from the frame and status bar. */
export function hasCover(bmp: Buffer) {
  const start = bmp.readUInt32LE(10)
  const width = bmp.readInt32LE(18)
  const height = bmp.readInt32LE(22)
  const rows = Math.abs(height)
  const pixel = bmp.readUInt16LE(28) / 8
  const stride = Math.ceil((width * pixel) / 4) * 4
  if (
    bmp.toString('ascii', 0, 2) !== 'BM' ||
    start < 54 ||
    width < 20 ||
    rows < 40 ||
    (pixel !== 3 && pixel !== 4) ||
    start + rows * stride > bmp.length
  )
    throw new Error()
  function drawn(top: number, bottom: number) {
    let lines = 0
    for (let y = Math.floor(top * rows); y < bottom * rows; y++) {
      const row = start + (height > 0 ? rows - y - 1 : y) * stride
      let dark = 765
      let light = 0
      for (let x = Math.floor(width * 0.1); x < width * 0.9; x++) {
        const at = row + x * pixel
        const value = bmp[at] + bmp[at + 1] + bmp[at + 2]
        dark = Math.min(dark, value)
        light = Math.max(light, value)
      }
      if (light - dark > 150) lines++
    }
    return lines >= 2
  }
  return drawn(0.2, 0.68) && drawn(0.68, 0.94)
}

/** The page waits for the picture. Never repeat a tap or a read fault. */
export async function takeCover(draw: () => Promise<boolean>) {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await wait(1500)
    try {
      if (await draw()) return
    } catch {
      throw new PictureFailure('reading the link cover')
    }
  }
  throw new PictureFailure('drawing the link cover')
}
