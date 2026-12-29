// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  deleteLateTraces,
  deleteTraces,
  KEPT_NOTES,
  noteDelete,
  restartClean,
} from '@/shared/db/delete-traces'

const TRIP = 'portugal-sample'

describe('Issue 519: what the trips leave outside the database', () => {
  const removeEntry = vi.fn()
  const deleteCache = vi.fn()
  const names = [
    `tabiki-map-${TRIP}:one`,
    'tabiki-pdf-ready-6.5.438',
    'tabiki-pdf',
    'a-store-of-tomorrow',
    'tabiki-pdf-viewer',
    'tabiki-planner-files',
    'workbox-precache-v2-https://tabiki.app/',
  ]
  /** The private folder of the browser holds these names. */
  const root = {
    removeEntry,
    *[Symbol.iterator]() {
      yield ['trkip-bookings', {}]
    },
  }

  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    vi.stubGlobal('caches', {
      keys: () => Promise.resolve(names),
      delete: deleteCache.mockReset().mockResolvedValue(true),
    })
    vi.stubGlobal('navigator', {
      storage: { getDirectory: () => Promise.resolve(root) },
    })
    removeEntry.mockReset().mockResolvedValue(undefined)
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('deletes each note that is not on the list, also a new kind', async () => {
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
    ]) {
      localStorage.setItem(key, '{}')
    }
    sessionStorage.setItem('tabiki:page-load', `1 /trips/${TRIP}`)
    await deleteTraces()
    expect(Object.keys(localStorage).sort()).toEqual([...KEPT_NOTES].sort())
    expect(sessionStorage).toHaveLength(0)
  })

  it('keeps the choices of the person without the names of the trips', async () => {
    localStorage.setItem(
      'trkip:preferences',
      JSON.stringify({
        defaultHomeCurrency: 'SGD',
        waveformWindow: { mode: 'all', startYear: 2027, endYear: 2027 },
        sheetDetentByTrip: { [TRIP]: 'full' },
        onboardingDismissedTrips: { [TRIP]: true },
      }),
    )
    await deleteTraces()
    expect(JSON.parse(localStorage.getItem('trkip:preferences')!)).toEqual({
      defaultHomeCurrency: 'SGD',
    })
  })

  it('deletes the saved maps and the oldest tickets', async () => {
    await deleteTraces()
    expect(deleteCache.mock.calls.flat()).toEqual(names.slice(0, 4))
    expect(removeEntry).toHaveBeenCalledWith('trkip-bookings', {
      recursive: true,
    })
  })

  it('deletes the rest when the browser refuses the private folder', async () => {
    localStorage.setItem(`tabiki:walks:${TRIP}`, '{}')
    removeEntry.mockRejectedValue(new DOMException('No', 'SecurityError'))
    await expect(deleteTraces()).resolves.toBeUndefined()
    expect(deleteCache).toHaveBeenCalledTimes(4)
    expect(localStorage).toHaveLength(0)
  })

  it.each([
    ['a window that starts again at once', 1_000, true, false],
    ['a window that the phone wakes an hour later', 3_600_000, true, true],
    ['a window that the person opens', 1_000, false, true],
  ])('cleans late notes only in %s', async (_name, age, restarts, stays) => {
    vi.stubGlobal('location', { reload: vi.fn() })
    vi.useFakeTimers()
    noteDelete()
    vi.advanceTimersByTime(age)
    if (restarts) restartClean()
    vi.useRealTimers()
    vi.spyOn(Date, 'now').mockReturnValue(
      Number(localStorage.getItem('tabiki:trips-deleted-at')) + age,
    )
    localStorage.setItem(`tabiki:walks:${TRIP}`, '{}')
    await deleteLateTraces()
    expect(localStorage.getItem(`tabiki:walks:${TRIP}`) !== null).toBe(stays)
    // The next start of the same window is a normal one.
    localStorage.setItem(`tabiki:walks:${TRIP}`, '{}')
    await deleteLateTraces()
    expect(localStorage.getItem(`tabiki:walks:${TRIP}`)).toBe('{}')
  })
})
