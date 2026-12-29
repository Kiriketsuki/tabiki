/** The rules on the server refuse more bytes than this. */
export const MAX_SHARE_BYTES = 900_000

/** What a check needs. It costs less transfer than the whole share. */
export interface ShareHead {
  readonly version: number
  readonly state: 'live' | 'stopped'
}

export interface LiveShare {
  readonly version: number
  readonly state: 'live'
  readonly body: Uint8Array
}

/** The planner stopped the link. This state is final. */
export interface StoppedShare {
  readonly version: number
  readonly state: 'stopped'
}

export type Share = LiveShare | StoppedShare

/** The phone keeps this and never the password. It must stay out of each export. */
export interface PlannerSession {
  readonly plannerId: string
  /** The screen names it when another person signed in. */
  readonly email: string
  readonly refreshToken: string
  /**
   * Names one sign-in. A renewal keeps it, and each new sign-in gets a new one. The
   * server can give the same refresh token to two sign-ins of one planner.
   */
  readonly signInId: string
}

export type ShareStoreReason =
  | 'offline'
  | 'unavailable'
  | 'still-signed-in'
  | 'phone-full'
  | 'phone-choice'
  | 'unconfirmed'
  | 'refused'
  | 'wrong-password'
  | 'sign-in-needed'
  | 'not-a-planner'
  | 'too-large'
  | 'cancelled'

const MESSAGES: Readonly<Record<ShareStoreReason, string>> = {
  offline: 'Tabiki cannot reach the server. Check the signal and try again.',
  unavailable: 'The server cannot answer now. Try again later.',
  'still-signed-in':
    'This phone is full. You are still signed in. Free some space and try again.',
  'phone-full': 'This phone is full. Free some space and try again.',
  'phone-choice': 'This phone could not confirm the change. Try again.',
  unconfirmed:
    'The server did not confirm this change. The group can still see the old version.',
  refused: 'The server refused this change.',
  'wrong-password': 'The email address or the password is wrong.',
  'sign-in-needed': 'Sign in again. The server does not know this phone.',
  'not-a-planner':
    'This account cannot publish trips. Sign in with the account of a planner.',
  'too-large': 'This trip is too large to share.',
  cancelled: 'A newer change replaced this one.',
}

export class ShareStoreError extends Error {
  constructor(readonly reason: ShareStoreReason) {
    super(MESSAGES[reason])
    this.name = 'ShareStoreError'
  }
}

export interface PutGuard {
  /** Cancels the request, also while it runs. */
  readonly signal?: AbortSignal
  /**
   * Decides at the last moment, after each renewal of the sign-in. It calls `send` when
   * the bytes may leave the phone. If it throws, they stay, and the caller gets that
   * error. `send` starts the request at once and does not wait for the answer.
   */
  readonly leave?: (send: () => void) => Promise<void>
}

/**
 * The only way to the server. A move to another host needs a second version of this
 * interface and nothing else. Each function throws a `ShareStoreError`.
 */
export interface ShareStore {
  signIn(email: string, password: string): Promise<PlannerSession>
  /** Returns null when the share does not exist. */
  check(shareId: string): Promise<ShareHead | null>
  /** Returns null when the share does not exist. */
  get(shareId: string): Promise<Share | null>
  /**
   * Replaces the whole share or changes nothing. The version must be exactly one
   * higher than the stored one. Returns the session to keep.
   *
   * Returns only after the server confirms the new version. After `offline` and
   * `unconfirmed`, the server can have the old or the new version. The change then
   * stays pending, and a stop must not show as done.
   */
  put(
    session: PlannerSession,
    shareId: string,
    share: Share,
    guard?: PutGuard,
  ): Promise<PlannerSession>
}
