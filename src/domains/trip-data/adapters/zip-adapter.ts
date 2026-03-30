import { zipSync } from 'fflate'
import type { ExportResult } from '@/domains/trip-data/types/export-types'

export function exportToZip(result: ExportResult): Blob {
  const encoder = new TextEncoder()
  const zipData: Record<string, Uint8Array> = {}

  for (const [filename, content] of result.files) {
    zipData[`${result.tripSlug}/${filename}`] = encoder.encode(content)
  }

  const zipped = zipSync(zipData)
  return new Blob([zipped.buffer as ArrayBuffer], { type: 'application/zip' })
}

export function downloadZip(blob: Blob, filename?: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename ?? 'export.zip'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
