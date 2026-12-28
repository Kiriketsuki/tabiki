import { dayText } from '@/shared/date-words'
import type { PlanChange, SeenStop } from './seen-plan'

export interface ChangeWords {
  readonly id: string
  /** The part in bold print. */
  readonly main: string
  readonly rest: string
}

const ANY_TIME = 'any time'

/** For example "Check in: 13:30" and ", was 13:00.". Another day has its name. */
export function changeWords(change: PlanChange, today: string): ChangeWords {
  const { kind, now } = change
  const { id, name } = now
  const day = now.date === today ? '' : `${dayText(now.date)}, `
  switch (kind) {
    case 'moved': {
      const { was } = change
      const main = `${day}${name}: ${now.time ?? ANY_TIME}`
      return { id, main, rest: `, was ${oldMoment(was, now)}.` }
    }
    case 'new':
      return {
        id,
        main: `${day}New:`,
        rest: ` ${name}, ${now.time ?? ANY_TIME}.`,
      }
    case 'place':
      return { id, main: `${day}New place:`, rest: ` ${name}, ${now.place}.` }
    case 'removed':
      return { id, main: `${day}Removed:`, rest: ` ${name}.` }
    case 'skipped':
      return { id, main: `${day}Skipped:`, rest: ` ${name}.` }
    case 'back':
      return {
        id,
        main: `${day}Back in the plan:`,
        rest: ` ${name}, ${now.time ?? ANY_TIME}.`,
      }
  }
}

function oldMoment(was: SeenStop, now: SeenStop): string {
  const time = was.time ?? ANY_TIME
  return was.date === now.date ? time : `${dayText(was.date)}, ${time}`
}
