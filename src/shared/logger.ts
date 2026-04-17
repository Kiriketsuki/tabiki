export interface Logger {
  error(message: string, context?: unknown): void
}

export const logger: Logger = {
  error(message, context) {
    if (typeof console === 'undefined') return

    if (typeof context === 'undefined') {
      console.error(message)
      return
    }

    console.error(message, context)
  },
}
