import type { Map as MapLibreMap } from 'maplibre-gl'

/** A phone gives the memory back within this time, or it needs a new map. */
const GIVE_BACK_MS = 2000

interface MaybeLost {
  readonly style?: unknown
  readonly _removed?: boolean
}

/**
 * Gives the map only while its layers can change. A phone can take the drawing
 * memory away, and MapLibre then has no style. A question about a layer throws,
 * and an error during the end of a page stops the change to the next page.
 */
export function drawable<T extends object>(
  map: T | null | undefined,
): T | null {
  const { style, _removed } = (map ?? {}) as MaybeLost
  return map && style !== null && !_removed ? map : null
}

/**
 * MapLibre draws again when the phone gives the memory back. Safari never does
 * so for a map that it ended. Then this asks for a new map, while a person looks.
 */
export function onMemoryGone(map: MapLibreMap, drawAgain: () => void): void {
  let timer: ReturnType<typeof setTimeout> | undefined
  const stop = () => {
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', wait)
  }
  const wait = () => {
    clearTimeout(timer)
    if (document.visibilityState !== 'visible') return
    timer = setTimeout(() => {
      stop()
      drawAgain()
    }, GIVE_BACK_MS)
  }
  map.on('webglcontextlost', () => {
    document.addEventListener('visibilitychange', wait)
    wait()
  })
  map.on('webglcontextrestored', stop)
  map.on('remove', stop)
}
