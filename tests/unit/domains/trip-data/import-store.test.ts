import { describe, it, expect, vi, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'

let nanoidCounter = 0
vi.mock('@/lib/trkip-format/ids/generate-id', async () => {
  const actual = await vi.importActual<
    typeof import('@/lib/trkip-format/ids/generate-id')
  >('@/lib/trkip-format/ids/generate-id')
  return {
    ...actual,
    generateNanoid: () => `nano${String(++nanoidCounter).padStart(3, '0')}`,
  }
})

// Import after mock registration so the mock is active
import { PlainError } from '@/domains/trip-data/services/plain-error'
import { useImportStore } from '@/domains/trip-data/stores/import-store'
import { makeMockAdapter } from '@test/helpers/makeMockAdapter'
import type { FullTrip } from '@/domains/trip/models/persisted'
import type { TripFolder } from '@/lib/trkip-format'

// ---------------------------------------------------------------------------
// Raw .trkip content helpers — mirrored from import-service.test.ts
// ---------------------------------------------------------------------------

const VALID_TRIP_FILE = `---
type: trip
format_version: "1.0"
name: Japan 2026
slug: japan-2026
start_date: 2026-04-01
end_date: 2026-04-05
home_currency: JPY
destinations:
  - name: Tokyo
    lat: 35.6762
    lng: 139.6503
---
`

const VALID_DAY_FILE = `---
type: day
format_version: "1.0"
trip: japan-2026
date: 2026-04-01
day_number: 1
items:
  - id: visit-temple
    type: activity
    name: Visit Temple
---
`

const MALFORMED_TRIP_FILE = `---
type: trip
format_version: "1.0"
name: Japan 2026
slug: japan-2026
start_date: 2026-04-01
end_date: 2026-04-05
home_currency: JPY
destinations:
  - name: Tokyo
    lat: not-a-number
    lng: 139.6503
---
`

function makeValidInput(): Map<string, string> {
  return new Map([
    ['trip.trkip', VALID_TRIP_FILE],
    ['2026-04-01.trkip', VALID_DAY_FILE],
  ])
}

// ---------------------------------------------------------------------------
// FullTrip fixture for conflict / merge tests
// ---------------------------------------------------------------------------

const EXISTING_FULL_TRIP: FullTrip = {
  trip: {
    id: 'japan-2026',
    slug: 'japan-2026',
    format_version: '1.0',
    name: 'Japan',
    start_date: '2026-04-01',
    end_date: '2026-04-05',
    home_currency: 'JPY',
    status: 'planning',
    body: '',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  },
  destinations: [],
  days: [],
  items: [],
  bookings: [],
  booking_links: [],
  booking_attachments: [],
  tags: [],
}

// TripFolder fixture used in prepareMerge / executeMerge tests
const INCOMING_FOLDER: TripFolder = {
  trip: {
    type: 'trip',
    format_version: '1.0',
    name: 'Japan 2026',
    slug: 'japan-2026',
    start_date: '2026-04-01',
    end_date: '2026-04-05',
    home_currency: 'JPY',
    destinations: [{ name: 'Tokyo', lat: 35.6762, lng: 139.6503 }],
    body: '',
  },
  days: [],
}

/**
 * Drives the store into 'conflict' phase via startImport, ready for prepareMerge.
 */
async function driveToConflict(
  store: ReturnType<typeof useImportStore>,
): Promise<void> {
  const adapter = makeMockAdapter()
  const findExistingTrip = vi.fn().mockResolvedValue(EXISTING_FULL_TRIP)
  const existsBySlugTrue = vi.fn().mockResolvedValue(true)
  await store.startImport(
    makeValidInput(),
    adapter,
    findExistingTrip,
    existsBySlugTrue,
  )
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
})

describe('useImportStore — initial state', () => {
  it('starts with phase idle and all refs null', () => {
    const store = useImportStore()

    expect(store.phase).toBe('idle')
    expect(store.importResult).toBeNull()
    expect(store.mergePlan).toBeNull()
    expect(store.error).toBeNull()
  })
})

describe('useImportStore — startImport', () => {
  const existsBySlug = vi.fn().mockResolvedValue(false)

  it('successful import transitions phase to done and sets importResult', async () => {
    const adapter = makeMockAdapter()
    const findExistingTrip = vi.fn().mockResolvedValue(null)
    const store = useImportStore()

    await store.startImport(
      makeValidInput(),
      adapter,
      findExistingTrip,
      existsBySlug,
    )

    expect(store.phase).toBe('done')
    expect(store.importResult).not.toBeNull()
    expect(store.importResult?.status).toBe('success')
    if (store.importResult?.status === 'success') {
      expect(store.importResult.trip.slug).toBe('japan-2026')
    }
    expect(store.error).toBeNull()
  })

  it('parse error transitions phase to error and sets error message', async () => {
    const adapter = makeMockAdapter()
    const findExistingTrip = vi.fn().mockResolvedValue(null)
    const store = useImportStore()

    const invalidInput = new Map([['trip.trkip', MALFORMED_TRIP_FILE]])
    await store.startImport(
      invalidInput,
      adapter,
      findExistingTrip,
      existsBySlug,
    )

    expect(store.phase).toBe('error')
    expect(store.error).not.toBeNull()
    expect(store.error!.length).toBeGreaterThan(0)
    // importResult is set to the error result so UI can inspect errors
    expect(store.importResult?.status).toBe('error')
  })

  it('conflict detection transitions phase to conflict and sets importResult', async () => {
    const adapter = makeMockAdapter()
    const findExistingTrip = vi.fn().mockResolvedValue(EXISTING_FULL_TRIP)
    const existsBySlugTrue = vi.fn().mockResolvedValue(true)
    const store = useImportStore()

    await store.startImport(
      makeValidInput(),
      adapter,
      findExistingTrip,
      existsBySlugTrue,
    )

    expect(store.phase).toBe('conflict')
    expect(store.importResult?.status).toBe('conflict')
    if (store.importResult?.status === 'conflict') {
      expect(store.importResult.existing).toEqual(EXISTING_FULL_TRIP)
      expect(store.importResult.incoming.trip.slug).toBe('japan-2026')
    }
  })

  it('executeBatch throwing transitions phase to error with a plain message', async () => {
    const adapter = makeMockAdapter({
      executeBatch: vi.fn().mockRejectedValue(new Error('SQLITE_CONSTRAINT')),
    })
    const findExistingTrip = vi.fn().mockResolvedValue(null)
    const store = useImportStore()

    await store.startImport(
      makeValidInput(),
      adapter,
      findExistingTrip,
      existsBySlug,
    )

    expect(store.phase).toBe('error')
    expect(store.error).toBe('Tabiki could not import the trip. Try again.')
  })

  it('non-Error throw in startImport uses fallback message', async () => {
    const adapter = makeMockAdapter({
      executeBatch: vi.fn().mockRejectedValue('string error'),
    })
    const findExistingTrip = vi.fn().mockResolvedValue(null)
    const store = useImportStore()

    await store.startImport(
      makeValidInput(),
      adapter,
      findExistingTrip,
      existsBySlug,
    )

    expect(store.phase).toBe('error')
    expect(store.error).toBe('Tabiki could not import the trip. Try again.')
  })
})

describe('useImportStore — prepareMerge', () => {
  it('sets phase to previewing and populates mergePlan', async () => {
    const store = useImportStore()
    await driveToConflict(store)

    store.prepareMerge(INCOMING_FOLDER, EXISTING_FULL_TRIP)

    expect(store.phase).toBe('previewing')
    expect(store.mergePlan).not.toBeNull()
    expect(store.mergePlan?.tripSlug).toBe('japan-2026')
    // Pinia wraps state in a reactive proxy — use deep equality, not reference equality
    expect(store.mergePlan?.incoming).toStrictEqual(INCOMING_FOLDER)
    expect(store.mergePlan?.existing).toStrictEqual(EXISTING_FULL_TRIP)
  })

  it('is a no-op when phase is not conflict', () => {
    const store = useImportStore()

    // phase is 'idle' — prepareMerge should be a no-op
    store.prepareMerge(INCOMING_FOLDER, EXISTING_FULL_TRIP)

    expect(store.phase).toBe('idle')
    expect(store.mergePlan).toBeNull()
  })
})

describe('useImportStore — executeMerge', () => {
  it('transitions phase applying → done and sets importResult on success', async () => {
    const adapter = makeMockAdapter()
    const store = useImportStore()
    await driveToConflict(store)

    store.prepareMerge(INCOMING_FOLDER, EXISTING_FULL_TRIP)

    const resolutions = new Map<string, 'keep-existing' | 'take-incoming'>()
    await store.executeMerge(resolutions, adapter)

    expect(store.phase).toBe('done')
    expect(store.importResult?.status).toBe('success')
    expect(store.error).toBeNull()
  })

  it('is a no-op when phase is not previewing (guards re-execution from done)', async () => {
    const adapter = makeMockAdapter()
    const store = useImportStore()
    await driveToConflict(store)

    store.prepareMerge(INCOMING_FOLDER, EXISTING_FULL_TRIP)
    await store.executeMerge(new Map(), adapter)

    // Now phase is 'done', mergePlan is still set (not cleared on success)
    expect(store.phase).toBe('done')
    expect(store.mergePlan).not.toBeNull()

    // Second call should be a no-op — phase stays 'done', no second DB call
    const adapter2 = makeMockAdapter()
    await store.executeMerge(new Map(), adapter2)

    expect(store.phase).toBe('done')
    expect(adapter2.executeBatch).not.toHaveBeenCalled()
  })

  it('is a no-op when called from idle phase (no merge plan)', async () => {
    const adapter = makeMockAdapter()
    const store = useImportStore()

    // phase is 'idle', no prepareMerge called
    await store.executeMerge(new Map(), adapter)

    expect(store.phase).toBe('idle')
    expect(adapter.executeBatch).not.toHaveBeenCalled()
  })

  it('transitions to error when applyMergePlan throws', async () => {
    const adapter = makeMockAdapter({
      executeBatch: vi.fn().mockRejectedValue(new Error('SQLITE_FULL')),
    })
    const store = useImportStore()
    await driveToConflict(store)

    store.prepareMerge(INCOMING_FOLDER, EXISTING_FULL_TRIP)
    await store.executeMerge(new Map(), adapter)

    expect(store.phase).toBe('error')
    expect(store.error).toBe(
      'This phone is full. Tabiki could not save your last change. Your earlier saves are safe. Free some space and try again.',
    )
    expect(store.mergePlan).not.toBeNull()
  })

  it('shows a reason that is written for the person', async () => {
    const adapter = makeMockAdapter({
      executeBatch: vi
        .fn()
        .mockRejectedValue(
          new PlainError('This trip changed. Open the file again.'),
        ),
    })
    const store = useImportStore()
    await driveToConflict(store)

    store.prepareMerge(INCOMING_FOLDER, EXISTING_FULL_TRIP)
    await store.executeMerge(new Map(), adapter)

    expect(store.error).toBe('This trip changed. Open the file again.')
  })

  it('non-Error throw in executeMerge uses fallback message', async () => {
    const adapter = makeMockAdapter({
      executeBatch: vi.fn().mockRejectedValue(42),
    })
    const store = useImportStore()
    await driveToConflict(store)

    store.prepareMerge(INCOMING_FOLDER, EXISTING_FULL_TRIP)
    await store.executeMerge(new Map(), adapter)

    expect(store.phase).toBe('error')
    expect(store.error).toBe('Tabiki could not save the trip. Try again.')
  })
})

describe('useImportStore — reset', () => {
  it('returns all state to initial values', async () => {
    const adapter = makeMockAdapter()
    const findExistingTrip = vi.fn().mockResolvedValue(null)
    const store = useImportStore()

    // Drive the store to a non-idle state
    const existsBySlug = vi.fn().mockResolvedValue(false)
    await store.startImport(
      makeValidInput(),
      adapter,
      findExistingTrip,
      existsBySlug,
    )
    expect(store.phase).toBe('done')

    store.reset()

    expect(store.phase).toBe('idle')
    expect(store.importResult).toBeNull()
    expect(store.mergePlan).toBeNull()
    expect(store.error).toBeNull()
  })
})
