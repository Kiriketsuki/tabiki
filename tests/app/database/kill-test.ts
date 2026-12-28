/**
 * Kills the app at random moments of a save, and looks at the trip after each start.
 * The Android walk and the iPhone check give it their own phone.
 */
import { setTimeout as wait } from 'node:timers/promises'
import { build } from 'vite'
import { DATABASE_RULES, PHONE_RULES } from './rules'

const LINE = /DATABASE (RULE|FAULT|WHOLE|BEGIN|SAVED) (.*)/
const START_LIMIT = 240_000
/** Longer than a save and its pause, so that a kill hits each part of both. */
const LONGEST_WAIT = 1500
const LOG_DELAY = 100
const RULES = DATABASE_RULES.length + PHONE_RULES.length

export interface KillPhone {
  /** Starts the app with the test page, and gives each line of its log. */
  start(onLine: (line: string) => void): Promise<void>
  /** SQLite keeps this file only while a save runs. */
  hasHalfSave(): boolean
}

export interface Kill {
  readonly name: string
  readonly times: number
  /** A kill without a warning must come inside a save at least once. */
  readonly isSudden: boolean
  /** An aimed kill waits until SQLite has its journal, and then a very short time. */
  readonly run: (isAimed: boolean) => Promise<void>
}

/** Puts the page of the test and all its parts into one text. */
export async function bundlePage(): Promise<string> {
  const result = await build({
    configFile: false,
    logLevel: 'warn',
    resolve: { alias: { '@': `${process.cwd()}/src` } },
    build: {
      write: false,
      lib: {
        entry: 'tests/app/database/page.ts',
        formats: ['iife'],
        name: 'databaseTest',
      },
    },
  })
  const [bundle] = [result].flat()
  if (!bundle || !('output' in bundle)) throw new Error('Vite made no page.')
  return bundle.output[0].code
}

interface Seen {
  rules: number
  whole: number
  begun: number
  saved: number
  fault: string
}

/** Waits until the log says so. A fault or a silent page ends the test. */
async function until(seen: Seen, isTrue: () => boolean): Promise<void> {
  const end = Date.now() + START_LIMIT
  while (!isTrue()) {
    if (seen.fault) throw new Error(seen.fault)
    if (Date.now() > end) throw new Error('The test page gives no answer.')
    await wait(1)
  }
}

/** Starts the app once and waits until its page looked at the trip. */
async function startAndLook(phone: KillPhone) {
  const seen: Seen = { rules: 0, whole: -1, begun: -1, saved: -1, fault: '' }
  await phone.start((line) => {
    const [, kind, text = ''] = LINE.exec(line) ?? []
    if (kind === 'RULE') seen.rules++
    if (kind === 'WHOLE') seen.whole = Number(text)
    if (kind === 'BEGIN') seen.begun = Number(text)
    if (kind === 'SAVED') seen.saved = Number(text)
    if (kind === 'FAULT') seen.fault ||= text
  })
  // One save must end first, or the next start cannot show that it is still there.
  await until(seen, () => seen.saved >= 0)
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
  console.log(`OK  The database keeps all ${RULES} rules`)

  for (const { name, times, isSudden, run } of kills) {
    let inside = 0
    let half = 0
    const first = seen.whole
    for (let index = 0; index < times; index++) {
      await wait(Math.random() * LONGEST_WAIT)
      // The others come at any moment, also in the pause right after a save.
      await run(index % 2 === 1)
      // The last lines of the log can still be on their way.
      await wait(LOG_DELAY)
      if (seen.fault) throw new Error(seen.fault)
      if (phone.hasHalfSave()) half++
      const { begun, saved: ready } = seen
      seen = await startAndLook(phone)
      // This save began and is not there, so the kill came before its end.
      if (seen.whole < begun) inside++
      if (seen.whole < ready) {
        throw new Error(
          `Save ${ready} was ready, but only ${seen.whole} is left.`,
        )
      }
    }
    // A kill that never comes inside a save proves nothing.
    if (isSudden && inside === 0)
      throw new Error(`No kill came inside a save: ${name}`)
    console.log(
      `OK  ${name}: ${times} times, ${inside} of them inside a save, ` +
        `${half} left half a save on the disk, ${seen.whole - first} saves, ` +
        `each trip whole`,
    )
  }
}
