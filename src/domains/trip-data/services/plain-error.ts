import { logger } from '@/shared/logger'
import { storageAdvice } from '@/shared/db/storage-full'

/** An error whose message is written for the person. */
export class PlainError extends Error {}

/**
 * Gives the text to show for an error. A technical reason goes to the log only,
 * because it does not help a person.
 */
export function plainReason(error: unknown, fallback: string): string {
  logger.error(`[import] ${fallback}`, error)
  // A full phone can be the cause of a plain error, and it has its own advice.
  const advice = storageAdvice(error)
  if (advice) return advice
  return error instanceof PlainError ? error.message : fallback
}
