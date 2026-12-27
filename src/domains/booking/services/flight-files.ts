import type { PersistedBookingAttachment } from '../models/persisted'
import { isPdf } from './AttachmentService'

export interface FlightFiles {
  /** The names of files that are gone or not complete. */
  readonly missing: readonly string[]
  /** The names of PDFs that may show an empty page without a signal. */
  readonly notReady: readonly string[]
}

interface Tools {
  readonly read: (path: string) => Promise<Blob>
  /** Gets the font maps of a PDF and says whether the phone has all of them. */
  readonly prepare: (ticket: Blob) => Promise<boolean>
  readonly progress: (checked: number) => void
  readonly isStopped: () => boolean
}

/**
 * Checks the files of a trip before a flight. It takes one file at a time,
 * because a phone has little memory for the pages of many PDFs. A stopped check
 * has no answer.
 */
export async function checkFlightFiles(
  files: readonly PersistedBookingAttachment[],
  { read, prepare, progress, isStopped }: Tools,
): Promise<FlightFiles | undefined> {
  const missing: string[] = []
  const notReady: string[] = []
  for (const [index, file] of files.entries()) {
    if (isStopped()) return undefined
    const blob = await read(file.file_path).catch(() => undefined)
    const size = blob && (await blob.arrayBuffer()).byteLength
    if (!blob || size !== file.size_bytes) missing.push(file.filename)
    else if (isPdf(file) && !(await prepare(blob).catch(() => false))) {
      notReady.push(file.filename)
    }
    progress(index + 1)
  }
  return isStopped() ? undefined : { missing, notReady }
}
