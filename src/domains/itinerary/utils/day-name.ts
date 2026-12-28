import type { PersistedDay } from '@/domains/trip/models/persisted'

/** The name that a person gave the day. "Day 4" only repeats the number. */
export function dayName({
  title,
  day_number: number,
}: Pick<PersistedDay, 'title' | 'day_number'>): string {
  const name = title?.trim() ?? ''
  return name === `Day ${number}` ? '' : name
}
