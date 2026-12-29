import { describe, it, expect, vi, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import type { FullTrip } from '@/domains/trip/models/persisted'

// ---------------------------------------------------------------------------
// Mock zip adapter — browser-dependent
// ---------------------------------------------------------------------------

vi.mock('@/domains/trip-data/adapters/zip-adapter', () => ({
  exportToZip: vi.fn().mockReturnValue(new Blob()),
  downloadZip: vi.fn(),
}))

// ---------------------------------------------------------------------------
// Mock cheatsheet raw import
// ---------------------------------------------------------------------------

vi.mock('@/../docs/trkip-format-cheatsheet.md?raw', () => ({
  default: '# Mock Cheatsheet\nThis is a mock.',
}))

// Import after mock registration
import { useSkillPackageStore } from '@/domains/trip-data/stores/skill-package-store'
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
  destinations: [
    {
      id: 'dest-1',
      trip_id: 'japan-2026',
      name: 'Tokyo',
      lat: 35.6762,
      lng: 139.6503,
      sort_order: 0,
    },
  ],
  days: [
    {
      id: 'day-001',
      trip_id: 'japan-2026',
      format_version: '1.0',
      date: '2026-04-01',
      day_number: 1,
      title: 'Arrival Day',
      body: '',
    },
    {
      id: 'day-002',
      trip_id: 'japan-2026',
      format_version: '1.0',
      date: '2026-04-02',
      day_number: 2,
      title: 'Exploration',
      body: '',
    },
  ],
  items: [
    {
      id: 'arrive-kix-a1b2',
      day_id: 'day-001',
      type: 'transport',
      name: 'Arrive at KIX',
      sort_order: 0,
    },
    {
      id: 'ramen-dinner-c3d4',
      day_id: 'day-001',
      type: 'meal',
      name: 'Ramen Dinner',
      sort_order: 1,
    },
    {
      id: 'fushimi-inari-e5f6',
      day_id: 'day-002',
      type: 'activity',
      name: 'Fushimi Inari',
      sort_order: 0,
    },
  ],
  bookings: [],
  booking_links: [],
  booking_attachments: [],
  tags: [],
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  // Reset clipboard mock
  Object.assign(navigator, {
    clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
  })
})

// ---------------------------------------------------------------------------
// Initial state
// ---------------------------------------------------------------------------

describe('useSkillPackageStore — initial state', () => {
  it('starts with phase idle, result null, error null', () => {
    const store = useSkillPackageStore()

    expect(store.phase).toBe('idle')
    expect(store.result).toBeNull()
    expect(store.error).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// buildPackage
// ---------------------------------------------------------------------------

describe('useSkillPackageStore — buildPackage', () => {
  it('phase: idle → building → complete on success', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const store = useSkillPackageStore()

    const phasesDuring: string[] = []
    const promise = store.buildPackage(
      'japan-2026',
      undefined,
      findWithEverything,
    )
    phasesDuring.push(store.phase) // should be 'building' before await resolves
    await promise

    expect(phasesDuring[0]).toBe('building')
    expect(store.phase).toBe('complete')
    expect(store.result).not.toBeNull()
    expect(store.error).toBeNull()
  })

  it('phase: idle → building → error on failure', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(null)
    const store = useSkillPackageStore()

    await store.buildPackage('nonexistent', undefined, findWithEverything)

    expect(store.phase).toBe('error')
    expect(store.error).toContain('nonexistent')
    expect(store.result).toBeNull()
  })

  it('result stored after success', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const store = useSkillPackageStore()

    await store.buildPackage('japan-2026', undefined, findWithEverything)

    expect(store.result).not.toBeNull()
    expect(store.result!.tripSlug).toBe('japan-2026')
    expect(store.result!.tripName).toBe('Japan 2026')
    expect(store.result!.files.has('README.md')).toBe(true)
    expect(store.result!.files.has('skill.md')).toBe(true)
  })

  it('phase guard — buildPackage is no-op when phase is not idle', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const store = useSkillPackageStore()

    await store.buildPackage('japan-2026', undefined, findWithEverything)
    expect(store.phase).toBe('complete')

    await store.buildPackage('japan-2026', undefined, findWithEverything)
    expect(findWithEverything).toHaveBeenCalledTimes(1) // called once by SkillPackageService (ExportService reuses loaded trip)
  })

  it('non-Error throw uses fallback message "Build failed"', async () => {
    const findWithEverything = vi.fn().mockRejectedValue('string error')
    const store = useSkillPackageStore()

    await store.buildPackage('japan-2026', undefined, findWithEverything)

    expect(store.phase).toBe('error')
    expect(store.error).toBe('Build failed')
  })
})

// ---------------------------------------------------------------------------
// downloadAsZip
// ---------------------------------------------------------------------------

describe('useSkillPackageStore — downloadAsZip', () => {
  it('calls exportToZip and downloadZip when complete', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const store = useSkillPackageStore()

    await store.buildPackage('japan-2026', undefined, findWithEverything)
    expect(store.phase).toBe('complete')

    await store.downloadAsZip()

    expect(exportToZip).toHaveBeenCalledOnce()
    expect(downloadZip).toHaveBeenCalledOnce()
  })

  it('downloads as trkip-skill.zip with trkip-skill/ prefix', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const store = useSkillPackageStore()

    await store.buildPackage('japan-2026', undefined, findWithEverything)
    await store.downloadAsZip()

    const zipArg = (exportToZip as ReturnType<typeof vi.fn>).mock.calls[0][0]
    expect(zipArg.tripSlug).toBe('trkip-skill')
    expect(downloadZip).toHaveBeenCalledWith(
      expect.any(Blob),
      'trkip-skill.zip',
    )
  })

  it('downloadAsZip is a no-op when phase is not complete', async () => {
    const store = useSkillPackageStore()

    await store.downloadAsZip()

    expect(exportToZip).not.toHaveBeenCalled()
    expect(store.phase).toBe('idle')
  })

  it('sets error but stays in complete phase when exportToZip throws', async () => {
    ;(exportToZip as ReturnType<typeof vi.fn>).mockImplementationOnce(() => {
      throw new Error('ZIP_FAILED')
    })

    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const store = useSkillPackageStore()

    await store.buildPackage('japan-2026', undefined, findWithEverything)
    await store.downloadAsZip()

    expect(store.phase).toBe('complete')
    expect(store.error).toBe('ZIP_FAILED')
  })
})

// ---------------------------------------------------------------------------
// copyToClipboard
// ---------------------------------------------------------------------------

describe('useSkillPackageStore — copyToClipboard', () => {
  it('calls navigator.clipboard.writeText when complete', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const store = useSkillPackageStore()

    await store.buildPackage('japan-2026', undefined, findWithEverything)
    await store.copyToClipboard()

    expect(navigator.clipboard.writeText).toHaveBeenCalledOnce()
    const text = (navigator.clipboard.writeText as ReturnType<typeof vi.fn>)
      .mock.calls[0][0] as string
    expect(text).toContain('======== FILE: README.md ========')
    expect(text).toContain('======== FILE: skill.md ========')
  })

  it('copyToClipboard is a no-op when phase is not complete', async () => {
    const store = useSkillPackageStore()

    await store.copyToClipboard()

    expect(navigator.clipboard.writeText).not.toHaveBeenCalled()
  })

  it('sets error but stays in complete phase when clipboard API rejects', async () => {
    Object.assign(navigator, {
      clipboard: {
        writeText: vi
          .fn()
          .mockRejectedValue(new Error('Clipboard unavailable')),
      },
    })

    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const store = useSkillPackageStore()

    await store.buildPackage('japan-2026', undefined, findWithEverything)
    await store.copyToClipboard()

    expect(store.phase).toBe('complete')
    expect(store.error).toBe('Clipboard unavailable')
  })
})

// ---------------------------------------------------------------------------
// reset
// ---------------------------------------------------------------------------

describe('useSkillPackageStore — reset', () => {
  it('reset: any → idle, result=null, error=null', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(FULL_TRIP)
    const store = useSkillPackageStore()

    await store.buildPackage('japan-2026', undefined, findWithEverything)
    expect(store.phase).toBe('complete')

    store.reset()

    expect(store.phase).toBe('idle')
    expect(store.result).toBeNull()
    expect(store.error).toBeNull()
  })

  it('reset from error state also clears error message', async () => {
    const findWithEverything = vi.fn().mockResolvedValue(null)
    const store = useSkillPackageStore()

    await store.buildPackage('nonexistent', undefined, findWithEverything)
    expect(store.phase).toBe('error')

    store.reset()

    expect(store.phase).toBe('idle')
    expect(store.error).toBeNull()
  })
})
