import type { Page } from '@playwright/test'

/** The phone needs longer for them than Android needs to end a page and its screen. */
const TURNS = 4000

interface Phone {
  Capacitor: {
    nativePromise(plugin: string, call: string, data?: object): Promise<unknown>
  }
}

/**
 * Runs inside the page. tsx adds a helper of its own to each function with a name, and the
 * page does not have it. So no function in here may have a name.
 */
export const ask = (turns: number): void => {
  const { Capacitor: phone } = window as unknown as Phone
  for (let turn = 0; turn < turns; turn++) {
    phone.nativePromise('PhoneBackup', 'state').catch(() => undefined)
    if (turn % 10 > 0) continue
    phone
      .nativePromise('TripDatabase', 'run', { sql: 'SELECT 1' })
      .catch(() => undefined)
    phone.nativePromise('TripFiles', 'list').catch(() => undefined)
  }
}

/**
 * Leaves many calls in the phone, so that some come to a plugin after its screen is gone.
 * The question about the backup takes long, and the question to the database waits for it.
 */
export const leaveCalls = (page: Page): Promise<void> =>
  page.evaluate(ask, TURNS)
