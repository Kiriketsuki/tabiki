import type { PersistedBooking } from '@/domains/booking/models/persisted'

export const CODE_PLACEHOLDER = '[code not shared]'

// A shorter code would also match common words and numbers.
const MIN_CODE_LENGTH = 4
// A code of this length is still rare when the search ignores spaces and dashes.
const MIN_LOOSE_LENGTH = 6

const PATTERN_CHARACTERS = /[\\^$.*+?()[\]{}|/]/g
const NOT_LETTER_OR_DIGIT = /[^\p{L}\p{N}]/gu

/** One field can hold two codes, or a word and a code. */
function codesOf({ confirmation_code }: PersistedBooking): string[] {
  const whole = confirmation_code?.trim() ?? ''
  const parts = whole.split(/[\s,;/|]+/).filter((part) => /\d/.test(part))
  return [whole, ...parts].filter((code) => code.length >= MIN_CODE_LENGTH)
}

/**
 * Finds the code as the booking holds it, and then in other forms. People write
 * "ABC123" also as "abc 123" or "ABC-123".
 */
function patternsOf(code: string): string[] {
  const exact = code
    .split(/\s+/)
    .map((part) => part.replace(PATTERN_CHARACTERS, '\\$&'))
    .join('\\s+')
  const characters = [...code.replace(NOT_LETTER_OR_DIGIT, '')]
  return characters.length >= MIN_LOOSE_LENGTH
    ? [exact, characters.join('[^\\p{L}\\p{N}]{0,3}')]
    : [exact]
}

/** Returns a function that takes each code of these bookings out of a text. */
export function createCodeFilter(
  bookings: readonly PersistedBooking[],
): (text: string) => string {
  const codes = [...new Set(bookings.flatMap(codesOf))]
  if (codes.length === 0) return (text) => text
  // The longest code goes first, because it can hold a shorter one.
  const patterns = codes
    .sort((a, b) => b.length - a.length)
    .flatMap(patternsOf)
    .join('|')
  const search = new RegExp(patterns, 'giu')
  return (text) => text.replace(search, CODE_PLACEHOLDER)
}

const DATE_OR_TIME =
  /\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}[./]\d{1,2}[./]\d{2,4}\b|\b\d{1,2}:\d{2}\b/g

const LOOKS_LIKE_A_CODE: readonly RegExp[] = [
  // Letters and digits together, such as X7K2PQ or AB-12345.
  /(?<![\p{L}\p{N}])(?=\p{L}*\p{N})(?=\p{N}*\p{L})[\p{L}\p{N}]{6,}/u,
  /\b(?=[A-Z-]*\d)(?=[\d-]*[A-Z])(?:[A-Z\d]-?){6,}\b/,
  // Seven digits or more, also in groups.
  /\d(?:[ -]?\d){6,}/,
  /\b(?:order|booking|reservation|confirmation|reference|voucher|ticket)s?\s*(?:number|no\b|nr\b|reference|ref\b|code|id\b|#)/i,
  /\bPNR\b/i,
  // "Pin" in small letters is a pin on the map.
  /\bPIN\b|\bpin(?:\s+code|\s*:)/,
]

/**
 * Finds the lines of a note that seem to hold a code. The share screen shows them
 * to the planner and asks, because the app cannot know each code.
 */
export function findCodeLines(note: string): string[] {
  return note
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => {
      const rest = line.replace(DATE_OR_TIME, ' | ')
      return LOOKS_LIKE_A_CODE.some((pattern) => pattern.test(rest))
    })
}
