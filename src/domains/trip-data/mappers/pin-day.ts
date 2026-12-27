import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedPin } from '@/domains/map/models/persisted'

const DATE = /^\d{4}-\d{2}-\d{2}/

/**
 * Reads the date from the day ID of a pin in a trip file.
 *
 * An import gives each day a new ID, so the day ID in the file has no match. It
 * still holds the date, because mapDay builds it as "slug/date-suffix".
 */
export function pinDate(dayId: string | null, slug: string): string | null {
  if (!dayId?.startsWith(`${slug}/`)) return null
  return DATE.exec(dayId.slice(slug.length + 1))?.[0] ?? null
}

/** Points the pins of a trip file to the days that the import makes. */
export function assignPinDays(
  pins: readonly PersistedPin[],
  days: readonly PersistedDay[],
  slug: string,
): PersistedPin[] {
  const idByDate = new Map(days.map((day) => [day.date, day.id]))
  return pins.map((pin) => {
    const date = pinDate(pin.day_id, slug)
    return { ...pin, day_id: (date && idByDate.get(date)) ?? null }
  })
}
