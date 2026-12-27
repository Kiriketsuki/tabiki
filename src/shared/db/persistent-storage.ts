import { logger } from '@/shared/logger'

/**
 * Asks the browser to keep the trip data when the device runs low on space.
 *
 * Returns false when the browser refuses or has no such feature. The app works
 * in both cases, so a refusal is not an error.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  const storage = navigator.storage as StorageManager | undefined
  if (typeof storage?.persist !== 'function') return false

  try {
    return (await storage.persisted()) || (await storage.persist())
  } catch (error) {
    logger.error('[storage] The browser did not answer the request.', error)
    return false
  }
}
