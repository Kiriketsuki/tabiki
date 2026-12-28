import { isValidDate } from '@/lib/trkip-format/validator/utils'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = [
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
]

const MS_PER_DAY = 86_400_000
const WEEKDAY_LETTERS = 'Mon '.length

/** `2027-05-14` as "Fri 14 May". */
export function dayText(date: string): string {
  const day = new Date(`${date}T00:00:00Z`)
  return `${WEEKDAYS[day.getUTCDay()]} ${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]}`
}

const timeOf = (date: string) => Date.parse(`${date}T00:00:00Z`)

/** `2027-05-13` as "Thu 13 May". An old trip can hold a day without a date. */
export function dayWords(date: string | undefined): string {
  if (!date) return ''
  return Number.isNaN(timeOf(date)) ? date : dayText(date)
}

/** `11:00` and `11:40` as "11:00 to 11:40". Either one can be missing. */
export function timeWords(start?: string, end?: string): string {
  if (start && end) return `${start} to ${end}`
  return start || (end ? `Until ${end}` : '')
}

/** `2027-05-10` and `2027-05-16` as "10 to 16 May 2027 · 7 days". */
export function tripDatesWords(
  start?: string,
  end?: string,
  showLength = true,
): string {
  if (!start) return ''
  const last = end || start
  if (!isValidDate(start) || !isValidDate(last)) {
    return last === start ? start : `${start} to ${last}`
  }

  const [startDay, startMonth] = dayMonth(start)
  const [endDay, endMonth] = dayMonth(last)
  const startYear = start.slice(0, 4)
  const endYear = last.slice(0, 4)
  const whole = `${endDay} ${endMonth} ${endYear}`
  if (!end) return whole

  const count = Math.round((timeOf(last) - timeOf(start)) / MS_PER_DAY) + 1
  const length = showLength ? ` · ${count} ${count === 1 ? 'day' : 'days'}` : ''
  if (start === last) return whole + length

  const sameYear = startYear === endYear
  const from = [
    startDay,
    sameYear && startMonth === endMonth ? '' : startMonth,
    sameYear ? '' : startYear,
  ]
  return `${from.filter(Boolean).join(' ')} to ${whole}${length}`
}

function dayMonth(date: string): string[] {
  return dayText(date).slice(WEEKDAY_LETTERS).split(' ')
}
