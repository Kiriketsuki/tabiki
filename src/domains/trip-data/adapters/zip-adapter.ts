import { downloadBlob } from '@/shared/download'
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

export function downloadZip(blob: Blob, filename?: string): void {
  downloadBlob(blob, filename ?? 'export.zip')
}
