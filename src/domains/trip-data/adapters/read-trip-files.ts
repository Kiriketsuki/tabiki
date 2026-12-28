import { unzipSync } from 'fflate'
import { TripSize, TripSizeError } from '@/lib/trkip-format/trip-size'
import { PlainError, plainReason } from '../services/plain-error'
import type { ImportFileError } from '../types/import-types'
import { adaptFiles } from './file-adapter'
import { isTripEntry } from './trip-entry'

export function tripReadError(
  error: unknown,
  fallback: string,
  file?: string,
): ImportFileError {
  if (error instanceof TripSizeError) {
    return { limit: true, error: error.message }
  }
  return { file, error: plainReason(error, fallback) }
}

export function readTripZip(bytes: Uint8Array): Map<string, string> {
  const total = new TripSize()
  let contents: Record<string, Uint8Array>
  try {
    contents = unzipSync(bytes, {
      filter({ name, size, originalSize }) {
        if (!isTripEntry(name)) return false
        total.add(size, originalSize)
        return true
      },
    })
  } catch (error) {
    if (error instanceof TripSizeError) throw error
    throw new PlainError('The ZIP file is damaged.')
  }
  const decoder = new TextDecoder()
  return adaptFiles(
    Object.entries(contents).map(([name, data]) => ({
      name,
      content: decoder.decode(data),
    })),
  )
}

export function readAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () =>
      reject(reader.error ?? new Error('FileReader failed'))
    reader.readAsText(file)
  })
}
