/** What the root user of a virtual phone can do with the database of the test app. */
import { execFileSync } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import { adb, APP, stopApp } from './android-phone'

export const DATABASE = `/data/data/${APP}/databases/tabiki.db`
const HALF_SAVE = `${DATABASE}-journal`
const ROOT_LIMIT = 120_000
/** Short beside a save, so that the kill comes before its end. */
const LONGEST_AIM_S = 0.02

export function answerOf(...args: readonly string[]): string {
  try {
    return adb(...args).trim()
  } catch {
    return ''
  }
}

/**
 * Only the root user of a virtual phone can look into the app and cut the power. The
 * change to root closes the connection, and that can also hit the command itself.
 */
export async function becomeRoot(): Promise<void> {
  const end = Date.now() + ROOT_LIMIT
  while (answerOf('id', '-u') !== '0') {
    if (Date.now() > end) throw new Error('The phone gives no root user.')
    try {
      execFileSync('adb', ['root'], { timeout: 30_000, stdio: 'pipe' })
      execFileSync('adb', ['wait-for-device'], { timeout: 60_000 })
    } catch {
      // The next question shows if it worked.
    }
    await wait(500)
  }
}

/**
 * The phone itself waits for the save, because each question from here takes longer
 * than a whole save. SQLite has its journal only while a save runs.
 */
export function atOnce(
  isAimed: boolean,
  command: string,
  longest = LONGEST_AIM_S,
): string {
  if (!isAimed) return command
  const seconds = (Math.random() * longest).toFixed(3)
  return `while [ ! -s ${HALF_SAVE} ]; do :; done; sleep ${seconds}; ${command}`
}

export function killApp(isAimed: boolean): Promise<void> {
  adb(atOnce(isAimed, `kill -9 $(pidof ${APP})`))
  // Android starts an app again that died in front of the person.
  stopApp()
  return Promise.resolve()
}

export const hasHalfSave = (): boolean =>
  Number(answerOf('stat', '-c', '%s', HALF_SAVE)) > 0
