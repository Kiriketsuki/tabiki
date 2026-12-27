import { TZDateMini } from '@date-fns/tz'

export interface Clock {
  now(): Date
}

/**
 * The one clock for everything that asks which day or which stop is now.
 * Saved records keep `new Date()`, because a test day must not change them.
 */
export const clock: Clock = {
  now: () => new Date(),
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

/** The moment when a clock in `zone` shows `time` (HH:MM) on `date` (YYYY-MM-DD). */
export function instantAt(date: string, time: string, zone: string): Date {
  const [year, month, day] = date.split('-').map(Number)
  const [hours, minutes] = time.split(':').map(Number)
  const local = new TZDateMini(year, month - 1, day, hours, minutes, 0, zone)
  return new Date(local.getTime())
}

/** The date (YYYY-MM-DD) that a clock in `zone` shows at `moment`. */
export function localDate(moment: Date, zone: string): string {
  const local = new TZDateMini(moment.getTime(), zone)
  return [
    String(local.getFullYear()).padStart(4, '0'),
    twoDigits(local.getMonth() + 1),
    twoDigits(local.getDate()),
  ].join('-')
}

/** The time (HH:MM) that a clock in `zone` shows at `moment`. */
export function localTime(moment: Date, zone: string): string {
  const local = new TZDateMini(moment.getTime(), zone)
  return `${twoDigits(local.getHours())}:${twoDigits(local.getMinutes())}`
}

function twoDigits(value: number): string {
  return String(value).padStart(2, '0')
}
