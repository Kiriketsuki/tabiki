import { saveFile } from '@/shared/save-file'
import { zipSync } from 'fflate'
import type { ExportResult } from '@/domains/trip-data/types/export-types'

export function exportToZip(result: ExportResult): Blob {
  const encoder = new TextEncoder()
  const zipData: Record<string, Uint8Array> = {}

  for (const [filename, content] of result.files) {
    zipData[`${result.tripSlug}/${filename}`] = encoder.encode(content)
  }

  const zipped = zipSync(zipData)
  return new Blob([zipped.buffer], { type: 'application/zip' })
}

export function downloadZip(blob: Blob, filename?: string) {
  return saveFile(blob, filename ?? 'export.zip')
}
