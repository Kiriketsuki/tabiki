// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { unzipSync } from 'fflate'
import {
  exportToZip,
  downloadZip,
} from '@/domains/trip-data/adapters/zip-adapter'
import type { ExportResult } from '@/domains/trip-data/types/export-types'

async function blobToUint8Array(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer())
}

function makeExportResult(overrides: Partial<ExportResult> = {}): ExportResult {
  return {
    files: new Map([
      ['trip.trkip', '---\ntype: trip\n---\n'],
      ['day-1.trkip', '---\ntype: day\n---\n'],
    ]),
    tripSlug: 'japan-2026',
    exportedAt: '2026-03-26T00:00:00.000Z',
    dayCount: 1,
    itemCount: 2,
    ...overrides,
  }
}

describe('exportToZip', () => {
  it('returns a Blob with type application/zip', () => {
    const result = makeExportResult()
    const blob = exportToZip(result)

    expect(blob).toBeInstanceOf(Blob)
    expect(blob.type).toBe('application/zip')
  })

  it('zip contains files nested under tripSlug folder', async () => {
    const result = makeExportResult()
    const blob = exportToZip(result)

    const buffer = await blobToUint8Array(blob)
    const unzipped = unzipSync(buffer)

    expect('japan-2026/trip.trkip' in unzipped).toBe(true)
    expect('japan-2026/day-1.trkip' in unzipped).toBe(true)
  })

  it('file contents in zip match original strings', async () => {
    const tripContent = '---\ntype: trip\nslug: japan-2026\n---\n'
    const dayContent = '---\ntype: day\nday_number: 1\n---\n'
    const result = makeExportResult({
      files: new Map([
        ['trip.trkip', tripContent],
        ['day-1.trkip', dayContent],
      ]),
    })

    const blob = exportToZip(result)
    const buffer = await blobToUint8Array(blob)
    const unzipped = unzipSync(buffer)
    const decoder = new TextDecoder()

    expect(decoder.decode(unzipped['japan-2026/trip.trkip'])).toBe(tripContent)
    expect(decoder.decode(unzipped['japan-2026/day-1.trkip'])).toBe(dayContent)
  })

  it('produces a non-empty blob for empty files map', () => {
    const result = makeExportResult({ files: new Map() })
    const blob = exportToZip(result)

    expect(blob).toBeInstanceOf(Blob)
    expect(blob.size).toBeGreaterThan(0) // zip still has header bytes
  })
})

describe('downloadZip', () => {
  let mockAnchor: {
    href: string
    download: string
    click: ReturnType<typeof vi.fn>
  }
  let mockCreateElement: ReturnType<typeof vi.fn>
  let mockAppendChild: ReturnType<typeof vi.fn>
  let mockRemoveChild: ReturnType<typeof vi.fn>

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  beforeEach(() => {
    vi.useFakeTimers()
    mockAnchor = { href: '', download: '', click: vi.fn() }
    mockCreateElement = vi.fn().mockReturnValue(mockAnchor)
    mockAppendChild = vi.fn().mockReturnValue(mockAnchor)
    mockRemoveChild = vi.fn().mockReturnValue(mockAnchor)

    vi.stubGlobal('document', {
      createElement: mockCreateElement,
      body: { appendChild: mockAppendChild, removeChild: mockRemoveChild },
    })
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn().mockReturnValue('blob:mock-url'),
      revokeObjectURL: vi.fn(),
    })
  })

  it('creates an anchor element and triggers a click', async () => {
    const blob = new Blob(['test'], { type: 'application/zip' })
    await downloadZip(blob, 'japan-2026.zip')

    expect(mockCreateElement).toHaveBeenCalledWith('a')
    expect(mockAnchor.click).toHaveBeenCalledOnce()
  })

  it('sets filename from argument', async () => {
    const blob = new Blob(['test'], { type: 'application/zip' })
    await downloadZip(blob, 'my-trip.zip')

    expect(mockAnchor.download).toBe('my-trip.zip')
  })

  it('uses default filename when not provided', async () => {
    const blob = new Blob(['test'], { type: 'application/zip' })
    await downloadZip(blob)

    expect(mockAnchor.download).toBe('export.zip')
  })

  it('keeps the URL for the download prompt for 40 seconds', async () => {
    const blob = new Blob(['test'], { type: 'application/zip' })
    await downloadZip(blob, 'japan-2026.zip')

    vi.advanceTimersByTime(39_999)
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:mock-url')
  })
})
