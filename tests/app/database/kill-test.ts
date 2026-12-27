/**
 * Kills the app at random moments of a save, and looks at the trip after each start.
 * The Android walk and the iPhone check give it their own phone.
 */
import { setTimeout as wait } from 'node:timers/promises'
import { FILE_RULES, PHONE_FILE_RULES } from './file-rules'
import { DATABASE_RULES, PHONE_RULES } from './rules'

const LINE = /DATABASE (RULE|FAULT|WHOLE|BEGIN|SAVED) (.*)/
const START_LIMIT = 90_000
/** Longer than a save and its pause, so that a kill hits each part of both. */
const LONGEST_WAIT = 1500
const LOG_DELAY = 100
const RULES = [DATABASE_RULES, PHONE_RULES, FILE_RULES, PHONE_FILE_RULES].flat()
  .length

export interface KillPhone {
  /** Starts the app with the test page, and gives each line of its log. */
  start(onLine: (line: string) => void): Promise<void>
  /** SQLite keeps this file only while a save runs. */
  hasHalfSave(): boolean
}

export interface Kill {
  readonly name: string
  readonly times: number
  readonly run: () => Promise<void>
}

/** Starts the app once and waits until its page looked at the trip. */
async function startAndLook(phone: KillPhone) {
  const seen = { rules: 0, whole: -1, begun: -1, saved: -1, fault: '' }
  await phone.start((line) => {
    const [, kind, text = ''] = LINE.exec(line) ?? []
    if (kind === 'RULE') seen.rules++
    if (kind === 'WHOLE') seen.whole = Number(text)
    if (kind === 'BEGIN') seen.begun = Number(text)
    if (kind === 'SAVED') seen.saved = Number(text)
    if (kind === 'FAULT') seen.fault ||= text
  })
  // One save must end first, or the next start cannot show that it is still there.
  const end = Date.now() + START_LIMIT
  while (seen.saved < 0 && !seen.fault && Date.now() < end) await wait(20)
  if (seen.fault) throw new Error(seen.fault)
  if (seen.saved < 0) throw new Error('The test page saved nothing.')
  return seen
}

export async function testDatabase(
  phone: KillPhone,
  kills: readonly Kill[],
): Promise<void> {
  let seen = await startAndLook(phone)
  if (seen.rules !== RULES) {
    throw new Error(`Only ${seen.rules} of ${RULES} rules ran.`)
  }
  console.log(`OK  The phone keeps all ${RULES} rules`)

  for (const { name, times, run } of kills) {
    let inside = 0
    let half = 0
    const first = seen.whole
    for (let index = 0; index < times; index++) {
      await wait(Math.random() * LONGEST_WAIT)
      await run()
      // The last lines of the log can still be on their way.
      await wait(LOG_DELAY)
      if (seen.begun > seen.saved) inside++
      if (phone.hasHalfSave()) half++
      const ready = seen.saved
      seen = await startAndLook(phone)
      if (seen.whole < ready) {
        throw new Error(
          `Save ${ready} was ready, but only ${seen.whole} is left.`,
        )
      }
    }
    // A kill that never comes inside a save proves nothing.
    if (inside === 0) throw new Error(`No kill came inside a save: ${name}`)
    console.log(
      `OK  ${name}: ${times} times, ${inside} of them inside a save, ` +
        `${half} left half a save on the disk, ${seen.whole - first} saves, ` +
        `each trip and ticket whole`,
    )
  }
}
