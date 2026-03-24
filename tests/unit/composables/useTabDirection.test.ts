import { describe, it, expect, vi, beforeEach } from 'vitest'

// ---- Mock vue-router -------------------------------------------------------

const mockBeforeEach = vi.fn()

vi.mock('vue-router', () => ({
  useRouter: vi.fn(() => ({
    beforeEach: mockBeforeEach,
  })),
}))

// ---- Mock vue (override onUnmounted only) ----------------------------------

let capturedOnUnmounted: (() => void) | undefined

vi.mock('vue', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue')>()
  return {
    ...actual,
    onUnmounted: vi.fn((fn: () => void) => {
      capturedOnUnmounted = fn
    }),
  }
})

// ---- Import under test (after mocks are in place) --------------------------

import { useTabDirection } from '@/app/composables/useTabDirection'

// ---- Helpers ---------------------------------------------------------------

type RouteLike = { meta: Record<string, unknown> }

function makeRoute(tabIndex?: number): RouteLike {
  return { meta: tabIndex !== undefined ? { tabIndex } : {} }
}

// ---- Tests -----------------------------------------------------------------

describe('useTabDirection', () => {
  let mockRemoveGuard: ReturnType<typeof vi.fn>

  beforeEach(() => {
    capturedOnUnmounted = undefined
    mockRemoveGuard = vi.fn()
    mockBeforeEach.mockClear()
    mockBeforeEach.mockReturnValue(mockRemoveGuard)
  })

  // -------------------------------------------------------------------------
  // Guard registration
  // -------------------------------------------------------------------------

  describe('guard registration', () => {
    it('calls router.beforeEach when the composable is used', () => {
      useTabDirection()
      expect(mockBeforeEach).toHaveBeenCalledOnce()
    })

    it('passes a function as the guard callback', () => {
      useTabDirection()
      expect(typeof mockBeforeEach.mock.calls[0][0]).toBe('function')
    })
  })

  // -------------------------------------------------------------------------
  // Direction logic
  // -------------------------------------------------------------------------

  describe('direction logic', () => {
    it('sets slide-left when toIndex > fromIndex', () => {
      const { transitionName } = useTabDirection()
      const guard = mockBeforeEach.mock.calls[0][0]

      guard(makeRoute(2), makeRoute(0))

      expect(transitionName.value).toBe('slide-left')
    })

    it('sets slide-right when toIndex < fromIndex', () => {
      const { transitionName } = useTabDirection()
      const guard = mockBeforeEach.mock.calls[0][0]

      guard(makeRoute(0), makeRoute(2))

      expect(transitionName.value).toBe('slide-right')
    })

    it('sets none when toIndex equals fromIndex', () => {
      const { transitionName } = useTabDirection()
      const guard = mockBeforeEach.mock.calls[0][0]

      guard(makeRoute(1), makeRoute(1))

      expect(transitionName.value).toBe('none')
    })

    it('sets none when tabIndex is missing from both routes', () => {
      const { transitionName } = useTabDirection()
      const guard = mockBeforeEach.mock.calls[0][0]

      guard(makeRoute(), makeRoute())

      expect(transitionName.value).toBe('none')
    })

    it('sets none when tabIndex is missing from the "to" route', () => {
      const { transitionName } = useTabDirection()
      const guard = mockBeforeEach.mock.calls[0][0]

      guard(makeRoute(), makeRoute(1))

      expect(transitionName.value).toBe('none')
    })

    it('sets none when tabIndex is missing from the "from" route', () => {
      const { transitionName } = useTabDirection()
      const guard = mockBeforeEach.mock.calls[0][0]

      guard(makeRoute(1), makeRoute())

      expect(transitionName.value).toBe('none')
    })
  })

  // -------------------------------------------------------------------------
  // Cleanup on unmount
  // -------------------------------------------------------------------------

  describe('cleanup on unmount', () => {
    it('registers the guard removal via onUnmounted', () => {
      useTabDirection()
      expect(capturedOnUnmounted).toBeDefined()
    })

    it('calls the guard removal function when unmounted', () => {
      useTabDirection()

      capturedOnUnmounted!()

      expect(mockRemoveGuard).toHaveBeenCalledOnce()
    })
  })

  // -------------------------------------------------------------------------
  // Return value
  // -------------------------------------------------------------------------

  describe('return value', () => {
    it('exposes transitionName ref initialised to "none"', () => {
      const { transitionName } = useTabDirection()
      expect(transitionName.value).toBe('none')
    })
  })
})
