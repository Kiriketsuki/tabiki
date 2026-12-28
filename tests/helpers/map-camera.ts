import { expect, type Page } from '@playwright/test'

export interface Camera {
  readonly lng: number
  readonly lat: number
  readonly zoom: number
}

/** The app keeps its map in a Pinia store. A camera that moves gives null. */
function readCamera(page: Page): Promise<Camera | null> {
  return page.evaluate(() => {
    const root = document.querySelector('#app') as unknown as {
      __vue_app__?: {
        config: {
          globalProperties: {
            $pinia: {
              _s: Map<string, { map: import('maplibre-gl').Map | null }>
            }
          }
        }
      }
    } | null
    const pinia = root?.__vue_app__?.config.globalProperties.$pinia
    const map = pinia?._s.get('map-core')?.map
    if (!map || map.isMoving()) return null
    const { lng, lat } = map.getCenter()
    return { lng, lat, zoom: map.getZoom() }
  })
}

/**
 * A second read after a short time proves that no other flight starts. WebKit at
 * GitHub draws without a graphics chip, so a flight can need more than 10 seconds.
 */
export async function restingCamera(page: Page): Promise<Camera> {
  let camera: Camera | null = null
  await expect(async () => {
    camera = await readCamera(page)
    expect(camera).not.toBeNull()
    await page.waitForTimeout(300)
    expect(await readCamera(page)).toEqual(camera)
  }).toPass({ timeout: 30_000 })
  return camera!
}
