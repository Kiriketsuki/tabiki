import { dayText } from '@/domains/today/today-text'
import { useNow } from '@/domains/today/composables/use-now'
import {
  clockOffset,
  localDate,
  localTime,
  phoneTimeZone,
} from '@/shared/clock'

/** "22:10" for a moment of today, and "Sun 27 Dec, 22:10" for each other day. */
export function momentWords(
  iso: string,
  now: Date,
  zone = phoneTimeZone(),
): string {
  const moment = new Date(iso)
  const date = localDate(moment, zone)
  const time = localTime(moment, zone)
  return date === localDate(now, zone) ? time : `${dayText(date)}, ${time}`
}

/** The words follow the real time, also past midnight and during a test day. */
export function useMomentWords(): (iso: string) => string {
  const now = useNow()
  return (iso) =>
    momentWords(iso, new Date(now.value.getTime() - clockOffset.value))
}
