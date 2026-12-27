// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const PNG_WIDTH_OFFSET = 16
const PNG_HEIGHT_OFFSET = 20

describe('app icons', () => {
  // A phone refuses to install the app when an icon is smaller than its name says.
  it.each([
    ['icon-192x192.png', 192],
    ['icon-512x512.png', 512],
    ['apple-touch-icon.png', 180],
  ])('%s is %i pixels wide and high', (name, size) => {
    const png = readFileSync(
      new URL(`../../../public/icons/${name}`, import.meta.url),
    )

    expect(png.readUInt32BE(PNG_WIDTH_OFFSET)).toBe(size)
    expect(png.readUInt32BE(PNG_HEIGHT_OFFSET)).toBe(size)
  })
})
