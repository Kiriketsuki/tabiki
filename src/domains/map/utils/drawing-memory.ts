import type { Map as MapLibreMap } from 'maplibre-gl'

/** A phone gives the memory back within this time, or it needs a new map. */
const GIVE_BACK_MS = 2000
/** A phone that takes the next map so soon has no memory for a map now. */
const TOO_SOON_MS = 10_000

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
 * Asks for a new map after the phone took the memory of this one, while a person
 * looks. MapLibre can draw the old map again, but its pins then stay grey, and
 * Safari does not always give the memory back. The result watches one map.
 */
export function watchMemory(
  drawAgain: () => void,
  giveUp: () => void,
): (map: MapLibreMap) => void {
  let lastLoss = -Infinity

  return (map) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let delay = GIVE_BACK_MS
    const stop = () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', wait)
    }
    const act = () => {
      stop()
      const isTooSoon = performance.now() - lastLoss < TOO_SOON_MS
      lastLoss = performance.now()
      if (isTooSoon) giveUp()
      else drawAgain()
    }
    const wait = () => {
      clearTimeout(timer)
      if (document.visibilityState === 'visible') timer = setTimeout(act, delay)
    }
    map.on('webglcontextlost', () => {
      document.addEventListener('visibilitychange', wait)
      wait()
    })
    map.on('webglcontextrestored', () => {
      delay = 0
      wait()
    })
    map.on('remove', stop)
  }
}
