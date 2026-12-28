/** So many stops keep a number on the map, also when the list shows fewer. */
export const LEAST_NEAR_STOPS = 7

/** The stops from `first` to `last`, and the ones around them up to `least`. */
export function nearStops(
  ids: readonly string[],
  first: number,
  last: number,
  least = LEAST_NEAR_STOPS,
): readonly string[] {
  const missing = Math.max(0, least - (last - first + 1))
  const before = Math.max(0, first - Math.floor(missing / 2))
  const start = Math.max(0, Math.min(before, ids.length - least))
  return ids.slice(start, Math.max(last + 1, start + least))
}
