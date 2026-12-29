export const MAP_PREFIX = 'tabiki:saved-map:'

/** A save writes one note per trip after it checks the tiles. Never read the places. */
export function savedMapCount(): number {
  return Object.keys(localStorage).filter((key) => key.startsWith(MAP_PREFIX))
    .length
}
