// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { deleteTraces, KEPT_NOTES } from '@/shared/db/delete-traces'

const TRIP = 'portugal-sample'

describe('Issue 519: what the trips leave outside the database', () => {
  const removeEntry = vi.fn()
  const deleteCache = vi.fn()
  const names = [
    `tabiki-map-${TRIP}:one`,
    'tabiki-pdf-ready-6.5.438',
    'tabiki-pdf',
    'workbox-precache',
  ]

  beforeEach(() => {
    localStorage.clear()
    vi.stubGlobal('caches', {
      keys: () => Promise.resolve(names),
      delete: deleteCache.mockReset().mockResolvedValue(true),
    })
    vi.stubGlobal('navigator', {
      storage: { getDirectory: () => Promise.resolve({ removeEntry }) },
    })
    removeEntry.mockReset().mockResolvedValue(undefined)
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('deletes each note, also a new kind, and leaves other apps alone', async () => {
    for (const key of [
      `tabiki:saved-map:${TRIP}`,
      `tabiki:walks:${TRIP}`,
      `tabiki:seen-plan:${TRIP}`,
      `trkip:map:viewport:${TRIP}`,
      'tabiki:coming-trips',
      'tabiki:test-day',
      'tabiki.lastBackupTrips',
      'tabiki:a-note-of-tomorrow',
      ...KEPT_NOTES,
      'another-app',
    ]) {
      localStorage.setItem(key, '{}')
    }
    await deleteTraces()
    expect(Object.keys(localStorage).sort()).toEqual(
      [...KEPT_NOTES, 'another-app'].sort(),
    )
  })

  it('keeps the choices of the person without the names of the trips', async () => {
    localStorage.setItem(
      'trkip:preferences',
      JSON.stringify({
        defaultHomeCurrency: 'SGD',
        sheetDetentByTrip: { [TRIP]: 'full' },
        onboardingDismissedTrips: { [TRIP]: true },
      }),
    )
    await deleteTraces()
    expect(JSON.parse(localStorage.getItem('trkip:preferences')!)).toEqual({
      defaultHomeCurrency: 'SGD',
      sheetDetentByTrip: {},
      onboardingDismissedTrips: {},
    })
  })

  it('deletes the saved maps and the oldest tickets', async () => {
    await deleteTraces()
    expect(deleteCache.mock.calls.flat()).toEqual(names.slice(0, 2))
    expect(removeEntry).toHaveBeenCalledWith('trkip-bookings', {
      recursive: true,
    })
  })

  it('deletes the rest when the browser refuses the private folder', async () => {
    localStorage.setItem(`tabiki:walks:${TRIP}`, '{}')
    removeEntry.mockRejectedValue(new DOMException('No', 'SecurityError'))
    await expect(deleteTraces()).resolves.toBeUndefined()
    expect(deleteCache).toHaveBeenCalledTimes(2)
    expect(localStorage).toHaveLength(0)
  })
})
