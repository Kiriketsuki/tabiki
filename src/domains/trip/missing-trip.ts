import { OPEN_MESSAGES } from '@/domains/sharing/services/open-messages'

interface Reason {
  readonly title: string
  readonly nextStep: string
}

/** The plan and Today open the same trips, so they say the same without one. */
export const MISSING_TRIP = {
  missing: {
    title: 'This trip did not open',
    nextStep: 'A link opens only a trip that is saved on this device.',
  },
  unreadable: {
    title: 'This trip did not open',
    nextStep:
      'Tabiki could not read the trip. Close the app and open it again.',
  },
  stopped: OPEN_MESSAGES.stopped,
  removed: {
    title: 'This trip is not on this phone any more',
    nextStep: 'Open the link again to get the trip back.',
  },
} as const satisfies Record<string, Reason>

/** The store tells it with these words. */
export const TRIP_NOT_FOUND = 'Tabiki cannot find this trip'

export type MissingReason = keyof typeof MISSING_TRIP
