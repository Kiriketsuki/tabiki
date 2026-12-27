import type { OpenProblem } from './open-service'

export interface OpenMessage {
  readonly title: string
  /** One clear next step for a person who never saw Tabiki before. */
  readonly nextStep: string
  readonly action?: 'try-again' | 'paste'
}

export const OPEN_MESSAGES: Readonly<
  Record<OpenProblem | 'no-storage' | 'no-server' | 'failed', OpenMessage>
> = {
  'incomplete-link': {
    title: 'This link is not complete',
    nextStep: 'Copy the whole link from the chat and paste it here.',
    action: 'paste',
  },
  'not-online': {
    title: 'This trip is not online',
    nextStep: 'Ask the person who planned the trip for a new link.',
  },
  stopped: {
    title: 'The planner stopped this link',
    nextStep: 'Ask the person who planned the trip for a new link.',
  },
  'newer-format': {
    title: 'This trip needs a newer Tabiki',
    nextStep: 'Close all Tabiki pages and open the link again.',
  },
  damaged: {
    title: 'Tabiki cannot read this trip',
    nextStep: 'Ask the person who planned the trip to publish it again.',
  },
  'phone-full': {
    title: 'This phone is full',
    nextStep: 'Free some space and try again.',
    action: 'try-again',
  },
  'not-saved': {
    title: 'This phone could not save the trip',
    nextStep: 'Try again. If it fails again, tell the person who planned it.',
    action: 'try-again',
  },
  offline: {
    title: 'There is no signal',
    nextStep: 'Try again when your phone is online.',
    action: 'try-again',
  },
  unavailable: {
    title: 'The server cannot answer now',
    nextStep: 'Wait a few minutes and try again.',
    action: 'try-again',
  },
  'no-storage': {
    title: 'This browser cannot keep the trip',
    nextStep: 'Open the link in Safari or Chrome.',
  },
  'no-server': {
    title: 'This version of Tabiki cannot open shared trips yet',
    nextStep: 'Ask the person who planned the trip.',
  },
  failed: {
    title: 'This trip did not open',
    nextStep: 'Close this page and open the link again.',
  },
}

/** Takes the secret from a pasted link, or from a pasted secret with no address. */
export function secretFromPaste(text: string): string {
  const pasted = text.trim()
  return pasted.slice(pasted.lastIndexOf('#') + 1)
}
