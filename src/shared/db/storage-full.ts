export const FULL_PHONE = 'This phone is full'
export const SAVE_ADVICE =
  'Tabiki could not save your last change. Your earlier saves are safe. Free some space and try again.'
export const FULL_MESSAGE = FULL_PHONE + '. ' + SAVE_ADVICE

export function isStorageFull(error: unknown): boolean {
  const seen = new Set<unknown>()
  while (error && !seen.has(error)) {
    seen.add(error)
    const { name, message, cause } = error as Error
    if (
      name === 'QuotaExceededError' ||
      /\b(?:database or disk is full|SQLITE_FULL|QuotaExceededError)\b/i.test(
        typeof error === 'string' ? error : (message ?? ''),
      )
    )
      return true
    error = cause
  }
  return false
}

// Keep the form and its inline error in place while the person frees space.
export function storageAdvice(error: unknown): string | null {
  if (!isStorageFull(error)) return null
  if (typeof window !== 'undefined')
    window.dispatchEvent(new Event('tabiki:storage-full'))
  return FULL_MESSAGE
}

export function saveError(error: unknown, fallback: string): string {
  return (
    storageAdvice(error) ?? (error instanceof Error ? error.message : fallback)
  )
}

// These writes have no store to hold the error for the caller.
export function rethrowSaveError(error: unknown): never {
  const advice = storageAdvice(error)
  if (advice) throw new Error(advice, { cause: error })
  throw error
}
