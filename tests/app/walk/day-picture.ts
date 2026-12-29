import { setTimeout as wait } from 'node:timers/promises'
import { LARGEST } from '../map-streets'

/** A paper without a map has few colours. The streets of one day have hundreds. */
const COLOURS = 250

export async function checkDayPicture(
  name: string,
  read: (part: 'day' | 'day-later') => { colours: number; largest: number },
  keepLog: () => void,
) {
  const { colours, largest } = read('day')
  if (colours < COLOURS || largest > LARGEST) {
    // Keep the page on the day. A later picture can explain a failure, never undo it.
    keepLog()
    await wait(40_000)
    read('day-later')
    keepLog()
    throw new Error(`The map is empty: ${name}`)
  }
}
