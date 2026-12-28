export interface MapScale {
  readonly label: string
  readonly widthPx: number
}

const EARTH_M = 40_075_016.686
const TILE_PX = 512
/** With a longer bar, the credits beside it need a third line on a small phone. */
const LONGEST_BAR_PX = 56
const STEPS = [5, 2, 1]

/** The longest round distance that fits the bar at this place of the map. */
export function mapScale(zoom: number, lat: number): MapScale | null {
  const metresPerPx =
    (EARTH_M * Math.cos((lat * Math.PI) / 180)) / (TILE_PX * 2 ** zoom)
  const longest = metresPerPx * LONGEST_BAR_PX
  if (!Number.isFinite(longest) || longest <= 0) return null

  const power = 10 ** Math.floor(Math.log10(longest))
  const step = STEPS.find((candidate) => candidate * power <= longest) ?? 1
  const metres = step * power
  return {
    label: metres >= 1000 ? `${metres / 1000} km` : `${metres} m`,
    widthPx: Math.round(metres / metresPerPx),
  }
}
