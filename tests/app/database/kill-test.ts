/**
 * Kills the app at random moments of a save, and looks at the trip after each start.
 * The Android walk and the iPhone check give it their own phone.
 */
import { setTimeout as wait } from 'node:timers/promises'
import { build } from 'vite'
import { FILE_RULES, PHONE_FILE_RULES } from './file-rules'
import { DATABASE_RULES, PHONE_RULES } from './rules'

const LINE = /DATABASE (RULE|FAULT|WHOLE|SAVED) (.*)/
const START_LIMIT = 90_000
/** Longer than two saves on a slow phone, so that a kill hits each part of one. */
const LONGEST_WAIT = 1500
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

/** Starts the app once and waits until its page looked at the trip. */
async function startAndLook(phone: KillPhone) {
  const seen = { rules: 0, whole: -1, saved: -1, fault: '' }
  await phone.start((line) => {
    const [, kind, text = ''] = LINE.exec(line) ?? []
    if (kind === 'RULE') seen.rules++
    if (kind === 'WHOLE') seen.whole = Number(text)
    if (kind === 'SAVED') seen.saved = Number(text)
    if (kind === 'FAULT') seen.fault ||= text
  })
  const end = Date.now() + START_LIMIT
  while (seen.whole < 0 && !seen.fault && Date.now() < end) await wait(20)
  if (seen.fault) throw new Error(seen.fault)
  if (seen.whole < 0) throw new Error('The test page gave no answer.')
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

  let hits = 0
  for (const { name, times, run } of kills) {
    let half = 0
    const first = seen.whole
    for (let index = 0; index < times; index++) {
      await wait(Math.random() * LONGEST_WAIT)
      await run()
      if (phone.hasHalfSave()) half++
      const saved = Math.max(seen.saved, seen.whole)
      seen = await startAndLook(phone)
      if (seen.whole < saved) {
        throw new Error(
          `Save ${saved} was ready, but only ${seen.whole} is left.`,
        )
      }
    }
    hits += half
    console.log(
      `OK  ${name}: ${times} times, ${half} of them inside a save, ` +
        `${seen.whole - first} saves, each trip and ticket whole`,
    )
  }
  if (hits === 0) throw new Error('No kill came inside a save.')
}
