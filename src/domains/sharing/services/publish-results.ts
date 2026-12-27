import type { CodeLine } from './code-check'
import type { ShareStoreReason } from './share-store'

export type PublishResult =
  | { readonly kind: 'published' }
  /** The app keeps the work and sends it later. */
  | { readonly kind: 'waiting'; readonly reason: ShareStoreReason }
  /** The planner did not see these lines yet. The app sent nothing. */
  | { readonly kind: 'check-lines'; readonly lines: readonly CodeLine[] }
  /** Another phone published. The planner must choose before the app replaces it. */
  | { readonly kind: 'newer' }
  /** The planner stopped this link. It never comes back. */
  | { readonly kind: 'stopped' }
  | { readonly kind: 'sign-in-needed' }
  /** The sign-in is good, but the server takes no share from this account. */
  | { readonly kind: 'not-a-planner' }
  /** The screen showed another planner than the one who is signed in now. */
  | { readonly kind: 'other-sign-in'; readonly email: string }
  /** The link belongs to the planner with this address. */
  | { readonly kind: 'other-planner'; readonly email: string }
  | { readonly kind: 'too-large' }
  /** The trip holds the pretended plan of a test day. The app sent nothing. */
  | { readonly kind: 'test-day' }
  /** A newer act took over. This work sent nothing more, and it answers for no tap. */
  | { readonly kind: 'replaced' }

/** Ends the work of a tap from any depth, with the result for the planner. */
export class WorkEnds extends Error {
  constructor(readonly result: PublishResult) {
    super(result.kind)
    this.name = 'WorkEnds'
  }
}
