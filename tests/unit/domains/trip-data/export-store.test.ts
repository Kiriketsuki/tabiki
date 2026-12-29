import { describe, it, expect, vi, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import type { FullTrip } from '@/domains/trip/models/persisted'
import type { ExportResult } from '@/domains/trip-data/types/export-types'

// ---------------------------------------------------------------------------
// Mock zip adapter — exportToZip and downloadZip are browser-dependent
// ---------------------------------------------------------------------------

vi.mock('@/domains/trip-data/adapters/zip-adapter', () => ({
  exportToZip: vi.fn().mockReturnValue(new Blob()),
  downloadZip: vi.fn(),
}))

// Import after mock registration
import { useExportStore } from '@/domains/trip-data/stores/export-store'
import {
  exportToZip,
  downloadZip,
} from '@/domains/trip-data/adapters/zip-adapter'

// ---------------------------------------------------------------------------
// FullTrip fixture
// ---------------------------------------------------------------------------

const FULL_TRIP: FullTrip = {
  trip: {
    id: 'japan-2026',
    slug: 'japan-2026',
    format_version: '1.0',
    name: 'Japan 2026',
    start_date: '2026-04-01',
    end_date: '2026-04-03',
    home_currency: 'JPY',
    status: 'planning',
    body: '',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  },
  destinations: [],
  days: [
    {
      id: 'day-001',
      trip_id: 'japan-2026',
      format_version: '1.0',
      date: '2026-04-01',
      day_number: 1,
      body: '',
    },
  ],
  items: [],
  bookings: [],
  booking_links: [],
  booking_attachments: [],
  tags: [],
}

const MOCK_EXPORT_RESULT: ExportResult = {
  files: new Map([['trip.trkip', '---\ntype: trip\n---\n']]),
  tripSlug: 'japan-2026',
  exportedAt: '2026-03-26T00:00:00.000Z',
  dayCount: 1,
  itemCount: 0,
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
})

describe('useExportStore — initial state', () => {
  it('starts with phase idle, result null, error null', () => {
    const store = useExportStore()

    expect(store.phase).toBe('idle')
    expect(store.result).toBeNull()
    expect(store.error).toBeNull()
  })
})

describe('useExportStore — exportTrip', () => {
  it('phase: idle → exporting → complete on success', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const store = useExportStore()

    const phasesDuring: string[] = []
    const promise = store.exportTrip(
      'japan-2026',
      undefined,
      findWithEverything,
    )
    phasesDuring.push(store.phase) // should be 'exporting' before await resolves
    await promise

    expect(phasesDuring[0]).toBe('exporting')
    expect(store.phase).toBe('complete')
    expect(store.result).not.toBeNull()
    expect(store.error).toBeNull()
  })

  it('phase: idle → exporting → error on failure', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(null)
    const store = useExportStore()

    await store.exportTrip('nonexistent', undefined, findWithEverything)

    expect(store.phase).toBe('error')
    expect(store.error).toContain('nonexistent')
    expect(store.result).toBeNull()
  })

  it('result stored after success', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const store = useExportStore()

    await store.exportTrip('japan-2026', undefined, findWithEverything)

    expect(store.result).not.toBeNull()
    expect(store.result!.tripSlug).toBe('japan-2026')
    expect(store.result!.files.has('trip.trkip')).toBe(true)
  })

  it('phase guard — exportTrip is no-op when phase is not idle', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const store = useExportStore()

    // First call succeeds → phase = complete
    await store.exportTrip('japan-2026', undefined, findWithEverything)
    expect(store.phase).toBe('complete')

    // Second call from 'complete' is a no-op
    await store.exportTrip('japan-2026', undefined, findWithEverything)
    expect(findWithEverything).toHaveBeenCalledTimes(1)
  })

  it('non-Error throw uses fallback message "Export failed"', async () => {
    const findWithEverything = vi.fn().mockRejectedValue('string error')
    const store = useExportStore()

    await store.exportTrip('japan-2026', undefined, findWithEverything)

    expect(store.phase).toBe('error')
    expect(store.error).toBe('Export failed')
  })
})

describe('useExportStore — downloadAsZip', () => {
  it('phase: complete → zipping → complete for downloadAsZip', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const store = useExportStore()

    await store.exportTrip('japan-2026', undefined, findWithEverything)
    expect(store.phase).toBe('complete')

    const saving = store.downloadAsZip()
    expect(store.phase).toBe('zipping')
    await saving
    expect(store.phase).toBe('complete')
    expect(exportToZip).toHaveBeenCalledOnce()
    expect(downloadZip).toHaveBeenCalledOnce()
  })

  it('downloadAsZip uses passed exportResult when provided', async () => {
    const store = useExportStore()
    // Manually put store in complete state with a result
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    await store.exportTrip('japan-2026', undefined, findWithEverything)

    await store.downloadAsZip(MOCK_EXPORT_RESULT)

    expect(exportToZip).toHaveBeenCalledWith(MOCK_EXPORT_RESULT)
    expect(downloadZip).toHaveBeenCalledWith(expect.any(Blob), 'japan-2026.zip')
  })

  it('downloadAsZip is a no-op when phase is not complete', async () => {
    const store = useExportStore()

    // phase is 'idle'
    await store.downloadAsZip()

    expect(exportToZip).not.toHaveBeenCalled()
    expect(store.phase).toBe('idle')
  })

  it('phase: complete → zipping → error when exportToZip throws', async () => {
    ;(exportToZip as ReturnType<typeof vi.fn>).mockImplementationOnce(() => {
      throw new Error('ZIP_FAILED')
    })

    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const store = useExportStore()

    await store.exportTrip('japan-2026', undefined, findWithEverything)
    await store.downloadAsZip()

    expect(store.phase).toBe('error')
    expect(store.error).toBe('ZIP_FAILED')
  })
})

describe('useExportStore — reset', () => {
  it('reset: any → idle, result=null, error=null', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const store = useExportStore()

    await store.exportTrip('japan-2026', undefined, findWithEverything)
    expect(store.phase).toBe('complete')

    store.reset()

    expect(store.phase).toBe('idle')
    expect(store.result).toBeNull()
    expect(store.error).toBeNull()
  })

  it('reset from error state also clears error message', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(null)
    const store = useExportStore()

    await store.exportTrip('nonexistent', undefined, findWithEverything)
    expect(store.phase).toBe('error')
    expect(store.error).not.toBeNull()

    store.reset()

    expect(store.phase).toBe('idle')
    expect(store.error).toBeNull()
  })
})
