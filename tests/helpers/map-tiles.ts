import type { Page } from '@playwright/test'
import { selectArea } from '@/domains/map/services/saved-area'

/** Two made-up streets with names, as OpenFreeMap sends them. */
const TILE =
  'GmB4AQoOdHJhbnNwb3J0YXRpb24ogCASEBICAAAYAiIICQDUFgqAQAASEBICAAEYAiIICQC0KQqAQAAaBG5hbWUiEwoRQ2Fsw6dhZGEgZG8gRHVxdWUiCgoIzp/OtM+Mz4IaZXgBChN0cmFuc3BvcnRhdGlvbl9uYW1lKIAgEhASAgAAGAIiCAkA1BYKgEAAEhASAgABGAIiCAkAtCkKgEAAGgRuYW1lIhMKEUNhbMOnYWRhIGRvIER1cXVlIgoKCM6fzrTPjM+C'
const VERSION = '20261220_080001_pt'
const ROOT = 'https://tiles.openfreemap.org/planet'

export type TileAnswer = 'tile' | 'fail' | 'wait'

/** Answers the map tiles itself, so that a test needs no network. */
export async function serveTiles(
  page: Page,
  answer: () => TileAnswer = () => 'tile',
): Promise<string[]> {
  const requests: string[] = []
  const headers = { 'Access-Control-Allow-Origin': '*' }
  await page.route(/^https:\/\//, (route) => route.abort())
  await page.route('https://tiles.openfreemap.org/styles/**', (route) =>
    route.fulfill({ headers, json: { version: 8, sources: {}, layers: [] } }),
  )
  await page.route(`${ROOT}**`, async (route) => {
    const url = route.request().url()
    requests.push(url)
    if (url === ROOT) {
      const tiles = [`${ROOT}/${VERSION}/{z}/{x}/{y}.pbf`]
      const json = { tilejson: '3.0.0', maxzoom: 14, minzoom: 0, tiles }
      return route.fulfill({ headers, json })
    }
    if (answer() === 'fail') return route.abort()
    if (answer() === 'wait') return
    // WebKit gives the size of a made-up answer only when the answer names it.
    const body = Buffer.from(TILE, 'base64')
    return route.fulfill({
      headers: { ...headers, 'Content-Length': String(body.length) },
      body,
    })
  })
  return requests
}

/** Puts a saved map on the phone, as "Save map" on the trip page does. */
export async function saveTiles(
  page: Page,
  trip: string,
  places: readonly { lat: number; lng: number }[],
): Promise<void> {
  const { tiles, stops, overviewZoom, maxZoom } = selectArea([], places)
  await page.evaluate(
    async ({ trip, tiles, encoded, ...area }) => {
      const body = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
      const name = `tabiki-map-${trip}:${crypto.randomUUID()}`
      const cache = await caches.open(name)
      for (const key of tiles) {
        const headers = { 'Content-Length': String(body.length) }
        await cache.put(`/__map/${key}`, new Response(body, { headers }))
      }
      const manifest = {
        ...area,
        trip,
        tiles,
        cache: name,
        persistent: true,
        lengths: tiles.map(() => body.length),
        styleVersion: 1,
        storageBytes: tiles.length * body.length,
        downloadBytes: 1,
        metadataBytes: null,
        savedAt: new Date().toISOString(),
      }
      const list = JSON.stringify(manifest)
      await cache.put('/__map/list', new Response(list))
      localStorage.setItem(`tabiki:saved-map:${trip}`, list)
    },
    {
      trip,
      tiles,
      stops,
      overviewZoom,
      maxZoom,
      version: VERSION,
      encoded: TILE,
    },
  )
}
