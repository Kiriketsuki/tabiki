/** A trip that this phone reads through a link. */
export interface FollowedTrip {
  readonly tripId: string
  readonly linkSecret: string
  readonly version: number
  /** The time from inside the locked text. */
  readonly publishedAt: string | null
  /** The last time that the server answered. */
  readonly checkedAt: string
}

/** A trip file needs a currency. This is the ISO 4217 code for "no currency". */
export const NO_CURRENCY = 'XXX'

const PREFIX = 'shared-'

/**
 * The id holds no part of the trip name, because the id is in the address of the
 * page, and the host can log that address.
 */
export const followedTripId = (shareId: string): string => PREFIX + shareId

export const isFollowedTripId = (tripId: string): boolean =>
  /^shared-[0-9a-f]{32}$/.test(tripId)
