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
  if (error instanceof PlainError) return error.message
  return storageAdvice(error) ?? fallback
}
