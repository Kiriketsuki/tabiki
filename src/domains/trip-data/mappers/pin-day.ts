import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedPin } from '@/domains/map/models/persisted'

const DATE = /^\d{4}-\d{2}-\d{2}/
const DATE_AFTER_LAST_SLASH = /\/(\d{4}-\d{2}-\d{2})[^/]*$/
const DATE_PREFIX = /^\d{4}-\d{2}-\d{2}-/

/**
 * Reads the date from the day ID of a pin in a trip file.
 *
 * An import gives each day a new ID, so the day ID in the file has no match. It
 * still holds the date, because mapDay builds it as "slug/date-suffix". The slug
 * can be the one of an old trip, because a person can copy the file by hand.
 */
export function pinDate(dayId: string | null, slug: string): string | null {
  if (dayId?.startsWith(`${slug}/`)) {
    return DATE.exec(dayId.slice(slug.length + 1))?.[0] ?? null
  }
  return DATE_AFTER_LAST_SLASH.exec(dayId ?? '')?.[1] ?? null
}

/**
 * Writes the date of its day into each pin for a trip file. The ID of a day that
 * the app made holds no date, and the date of an imported day can change later.
 * The import needs the right date, because it gives each day a new ID.
 */
export function writePinDates(
  pins: readonly PersistedPin[],
  days: readonly PersistedDay[],
  slug: string,
): PersistedPin[] {
  const dayById = new Map(days.map((day) => [day.id, day]))
  return pins.map((pin) => {
    const day = dayById.get(pin.day_id ?? '')
    if (!day) return { ...pin, day_id: null }
    // Only the date counts. The rest keeps the ID the same in each export.
    const suffix = day.id.startsWith(`${slug}/`)
      ? day.id.slice(slug.length + 1).replace(DATE_PREFIX, '')
      : day.id
    return { ...pin, day_id: `${slug}/${day.date}-${suffix}` }
  })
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
