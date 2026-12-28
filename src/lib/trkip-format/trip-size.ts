const MAX_TEXT_BYTES = 20_000_000
const MAX_FILES = 1_000

export class TripSizeError extends Error {}

/** One count for the whole selection, including files in nested folders. */
export class TripSize {
  #files = 0
  #bytes = 0

  add(size: number, originalSize = size): void {
    // A stored ZIP entry uses its actual size. A compressed entry can grow.
    this.#bytes += Math.max(size, originalSize)
    this.#files += 1
    if (this.#files > MAX_FILES) {
      throw new TripSizeError(
        'This trip is too large for Tabiki. It has more than 1,000 trip files.',
      )
    }
    if (this.#bytes > MAX_TEXT_BYTES) {
      throw new TripSizeError(
        'This trip is too large for Tabiki. Its trip files have more than 20 MB.',
      )
    }
  }

  addText(text: string): void {
    // UTF-8 needs at least one byte per code unit. Skip a needless large copy.
    this.add(text.length > MAX_TEXT_BYTES ? text.length : new Blob([text]).size)
  }
}
