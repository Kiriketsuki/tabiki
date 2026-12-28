export interface RequestLimit {
  /** Counts one request. Returns false when this request must not go now. */
  take(): boolean
}

/** Holds a phone to `most` requests in each window of `windowMs`. */
export function requestLimit(
  most: number,
  windowMs: number,
  now: () => number = Date.now,
): RequestLimit {
  let sent: readonly number[] = []
  return {
    take() {
      const recent = sent.filter((moment) => now() - moment < windowMs)
      const isOpen = recent.length < most
      sent = isOpen ? [...recent, now()] : recent
      return isOpen
    },
  }
}
