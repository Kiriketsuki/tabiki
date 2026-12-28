// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { phoneIcon } from '../../../scripts/shell-pages.mjs'

const PNG_WIDTH_OFFSET = 16
const PNG_HEIGHT_OFFSET = 20
const PNG_COLOUR_OFFSET = 25
const COLOUR_WITHOUT_ALPHA = 2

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

  it.each([
    ['store', '#17634e'],
    ['test', '#142329'],
  ])('uses the right tickets for the %s app', (kind, colour) => {
    const xml = readFileSync(phoneIcon('android', kind), 'utf8')
    expect(xml).toContain(`android:fillColor="${colour}"`)
    // Apple refuses an app with a transparent icon.
    const png = readFileSync(phoneIcon('ios', kind))
    expect(png.readUInt32BE(PNG_WIDTH_OFFSET)).toBe(1024)
    expect(png.readUInt32BE(PNG_HEIGHT_OFFSET)).toBe(1024)
    expect(png.readUInt8(PNG_COLOUR_OFFSET)).toBe(COLOUR_WITHOUT_ALPHA)
  })

  it('keeps the test icon by default', () => {
    expect(phoneIcon('ios')).toBe(phoneIcon('ios', 'test'))
    expect(() => phoneIcon('android', 'typo')).toThrow()
  })
})
