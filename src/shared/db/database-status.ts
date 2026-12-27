import type { InjectionKey } from 'vue'

/** True when the trip database did not open at startup. */
export const DATABASE_FAILED_KEY: InjectionKey<boolean> =
  Symbol('databaseFailed')
