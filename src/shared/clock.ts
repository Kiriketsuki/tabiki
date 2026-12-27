import { tzOffset } from '@date-fns/tz'
import { readonly, shallowRef } from 'vue'

const MS_PER_MINUTE = 60_000
const MINUTES_PER_DAY = 24 * 60

export interface Clock {
  now(): Date
}

/**
 * The one clock for everything that asks which day or which stop is now.
 * Saved records keep `new Date()`, because a test day must not change them.
 */
export const clock: Clock = {
  now: () => new Date(Date.now() + offset.value),
}

const offset = shallowRef(0)

/** How far the clock is from the real time. Zero, except during a test day. */
export const clockOffset = readonly(offset)

/** Only the test day calls this. */
export function setClockOffset(milliseconds: number): void {
  offset.value = milliseconds
}

export function phoneTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}

export function isTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || value === '') return false
  try {
    new Intl.DateTimeFormat('en', { timeZone: value })
    return true
  } catch {
    return false
  }
}

/**
 * The moment when a clock in `zone` shows `time` (HH:MM) on `date` (YYYY-MM-DD).
 * When the clock goes back, the hour exists twice, and the first one counts.
 * When the clock goes forward, a time that it skips becomes one hour later.
 */
export function instantAt(date: string, time: string, zone: string): Date {
  const asUtc = new Date(`${date}T${time}:00Z`)
  // The day before and the day after hold both offsets around a clock change.
  const offsets = [-MINUTES_PER_DAY, MINUTES_PER_DAY].map((minutes) =>
    tzOffset(zone, shift(asUtc, minutes)),
  )
  const first = offsets.find(
    (offset) => tzOffset(zone, shift(asUtc, -offset)) === offset,
  )
  return shift(asUtc, -(first ?? Math.min(...offsets)))
}

/** The minutes that a clock in `zone` is ahead of UTC at `moment`. */
export function utcOffset(moment: Date, zone: string): number {
  return tzOffset(zone, moment)
}

/** The date (YYYY-MM-DD) that a clock in `zone` shows at `moment`. */
export function localDate(moment: Date, zone: string): string {
  return wallClock(moment, zone).slice(0, 10)
}

/** The time (HH:MM) that a clock in `zone` shows at `moment`. */
export function localTime(moment: Date, zone: string): string {
  return wallClock(moment, zone).slice(11, 16)
}

/**
 * The date and time in `zone` as ISO text. The Date class of the library fails
 * in a browser test that sets the clock, because the test replaces `Date`.
 */
function wallClock(moment: Date, zone: string): string {
  return shift(moment, tzOffset(zone, moment)).toISOString()
}

function shift(moment: Date, minutes: number): Date {
  return new Date(moment.getTime() + minutes * MS_PER_MINUTE)
}
