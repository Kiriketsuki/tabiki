import type { PersistedItem } from '@/domains/itinerary/models/persisted'

/** Compares every field. A missing field and an undefined field are the same. */
export function isSameStop(
  a: PersistedItem | undefined,
  b: PersistedItem | undefined,
): boolean {
  return toText(a) === toText(b)
}

export function areSameStops(
  a: readonly PersistedItem[],
  b: readonly PersistedItem[],
): boolean {
  return toText(a) === toText(b)
}

export function isSamePlace(a: PersistedItem, b: PersistedItem): boolean {
  return toText(a.location) === toText(b.location)
}

/** JSON with sorted keys, because a save can change the order of the fields. */
function toText(value: unknown): string {
  return (
    JSON.stringify(value, (_key, part: unknown) =>
      part !== null && typeof part === 'object' && !Array.isArray(part)
        ? Object.fromEntries(
            Object.entries(part).sort(([a], [b]) => (a < b ? -1 : 1)),
          )
        : part,
    ) ?? ''
  )
}
