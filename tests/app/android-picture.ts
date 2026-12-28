/** What a picture of the virtual Android phone shows: the map and the ticket. */
import type { Page } from '@playwright/test'

/** An empty page has no dark point, and the letters have some thousand. */
export const DARK_POINTS = 1000

export interface MapColours {
  readonly colours: number
  /** The part of the map that has its most frequent colour, from 0 to 1. */
  readonly largest: number
}

/** Counts the dark points of the ticket, so that an empty page does not pass. */
export const darkPoints = (page: Page): Promise<number> =>
  page
    .getByRole('dialog')
    .locator('canvas')
    .evaluate((canvas: HTMLCanvasElement) => {
      const { width, height } = canvas
      const image = canvas.getContext('2d')?.getImageData(0, 0, width, height)
      const { data = [] } = image ?? {}
      let dark = 0
      for (let at = 0; at < data.length; at += 4) {
        if (data[at] < 100 && data[at + 3] > 200) dark++
      }
      return dark
    })

/** Looks at the colours of the map in a picture of the complete screen. */
export const coloursOfTheMap = (
  page: Page,
  picture: Buffer,
): Promise<MapColours> =>
  page.evaluate(`(async () => {
    const box = document.querySelector('[data-map-canvas] canvas').getBoundingClientRect()
    const bytes = Uint8Array.from(atob('${picture.toString('base64')}'), (sign) => sign.charCodeAt(0))
    const image = await createImageBitmap(new Blob([bytes]))
    const scale = image.width / innerWidth
    const pen = new OffscreenCanvas(image.width, image.height).getContext('2d')
    pen.drawImage(image, 0, 0)
    const { data } = pen.getImageData(
      box.x * scale, box.y * scale, box.width * scale, box.height * scale)
    const points = new Map()
    for (let at = 0; at < data.length; at += 4) {
      const colour = (data[at] >> 3) << 10 | (data[at + 1] >> 3) << 5 | data[at + 2] >> 3
      points.set(colour, (points.get(colour) ?? 0) + 1)
    }
    return { colours: points.size, largest: Math.max(...points.values()) / (data.length / 4) }
  })()`)
