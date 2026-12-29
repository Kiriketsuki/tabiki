const SHORT_WEEKDAYS = [
  'Sun',
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
] as const
const LONG_WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const
const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const
const LONG_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const

const pad2 = (value: number): string => String(value).padStart(2, '0')

/** Builds a local midnight Date when the calendar date is real, otherwise null. */
export function makeLocalDate(
  year: number,
  month: number,
  day: number,
): Date | null {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null
  }
  const date = new Date(year, month - 1, day)
  date.setFullYear(year)
  return date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
    ? date
    : null
}

/** Parses strict YYYY-MM-DD into a local midnight Date, or null if invalid. */
export function parseIsoDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  return makeLocalDate(Number(match[1]), Number(match[2]), Number(match[3]))
}

/** Formats a local Date as YYYY-MM-DD. */
export function formatIsoDate(date: Date): string {
  return `${String(date.getFullYear()).padStart(4, '0')}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

/** Formats a local Date as "EEE d MMM yyyy", for example "Mon 10 May 2027". */
export function formatShortDate(date: Date): string {
  return `${SHORT_WEEKDAYS[date.getDay()]} ${date.getDate()} ${SHORT_MONTHS[date.getMonth()]} ${date.getFullYear()}`
}

/** Formats a local Date as "MMMM yyyy", for example "April 2026". */
export function formatMonthYear(date: Date): string {
  return `${LONG_MONTHS[date.getMonth()]} ${date.getFullYear()}`
}

/** Formats a local Date as "EEEE, d MMMM yyyy", for example "Wednesday, 15 April 2026". */
export function formatLongDate(date: Date): string {
  return `${LONG_WEEKDAYS[date.getDay()]}, ${date.getDate()} ${LONG_MONTHS[date.getMonth()]} ${date.getFullYear()}`
}

export function startOfMonth(date: Date): Date {
  const result = new Date(date.getFullYear(), date.getMonth(), 1)
  result.setFullYear(date.getFullYear())
  return result
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

export function addMonths(date: Date, months: number): Date {
  const year = date.getFullYear()
  const targetMonth = date.getMonth() + months
  const lastDay = new Date(year, targetMonth + 1, 0).getDate()
  return new Date(year, targetMonth, Math.min(date.getDate(), lastDay))
}

export function eachDayOfMonth(month: Date): Date[] {
  const year = month.getFullYear()
  const monthIndex = month.getMonth()
  const count = new Date(year, monthIndex + 1, 0).getDate()
  return Array.from({ length: count }, (_, index) => {
    const day = new Date(year, monthIndex, index + 1)
    day.setFullYear(year)
    return day
  })
}

export function isSameDay(left: Date, right: Date): boolean {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  )
}

export function isSameMonth(left: Date, right: Date): boolean {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth()
  )
}

export function isBefore(left: Date, right: Date): boolean {
  return left.getTime() < right.getTime()
}

const MONTH_INDEX: Readonly<Record<string, number>> = Object.fromEntries(
  SHORT_MONTHS.map((name, index) => [name.toLowerCase(), index + 1]),
)

export function shortMonthNumber(name: string): number | undefined {
  return MONTH_INDEX[name.toLowerCase()]
}
