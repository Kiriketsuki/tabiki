import { describe, it, expect, vi, beforeEach } from 'vitest'

// ---------------------------------------------------------------------------
// Mock @/lib/trkip-format — generateItemId, generateTripSlug, serializeFolder, FORMAT_VERSION
// ---------------------------------------------------------------------------

const mockGenerateItemId = vi.fn((name: string) => `id-${name}`)
const mockGenerateTripSlug = vi.fn((name: string) =>
  name.toLowerCase().replace(/\s+/g, '-'),
)
const mockSerializeFolder = vi.fn(() => new Map([['trip.trkip', 'serialized']]))

vi.mock('@/lib/trkip-format', () => ({
  generateItemId: (...args: unknown[]) =>
    mockGenerateItemId(...(args as [string])),
  generateTripSlug: (...args: unknown[]) =>
    mockGenerateTripSlug(...(args as [string])),
  serializeFolder: (...args: unknown[]) =>
    mockSerializeFolder(...(args as Parameters<typeof mockSerializeFolder>)),
  FORMAT_VERSION: '1.0',
}))

// ---------------------------------------------------------------------------
// Import under test (after mock)
// ---------------------------------------------------------------------------

import { useFormBuilder } from '@/domains/trip-data/composables/use-form-builder'
import type {
  DestinationForm,
  FormItem,
} from '@/domains/trip-data/composables/use-form-builder'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeItemInput(
  overrides: Partial<Omit<FormItem, 'id'>> = {},
): Omit<FormItem, 'id'> {
  return {
    type: 'activity',
    name: 'Museum Visit',
    time_start: '10:00',
    time_end: '12:00',
    duration: null,
    category: '',
    location: null,
    cost: null,
    booked: false,
    ...overrides,
  }
}

function makeDestination(
  overrides: Partial<DestinationForm> = {},
): DestinationForm {
  return {
    name: 'Tokyo',
    lat: 35.6762,
    lng: 139.6503,
    ...overrides,
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('useFormBuilder', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGenerateItemId.mockImplementation((name: string) => `id-${name}`)
    mockGenerateTripSlug.mockImplementation((name: string) =>
      name.toLowerCase().replace(/\s+/g, '-'),
    )
    mockSerializeFolder.mockReturnValue(new Map([['trip.trkip', 'serialized']]))
  })

  // -------------------------------------------------------------------------
  // Initial state
  // -------------------------------------------------------------------------

  describe('initial state', () => {
    it('wizardStep starts as "trip"', () => {
      const { wizardStep } = useFormBuilder()
      expect(wizardStep.value).toBe('trip')
    })

    it('tripData starts with empty name, slug, and dates', () => {
      const { tripData } = useFormBuilder()
      expect(tripData.value.name).toBe('')
      expect(tripData.value.slug).toBe('')
      expect(tripData.value.start_date).toBe('')
      expect(tripData.value.end_date).toBe('')
    })

    it('tripData starts with default currency SGD', () => {
      const { tripData } = useFormBuilder()
      expect(tripData.value.home_currency).toBe('SGD')
    })

    it('tripData starts with empty destinations', () => {
      const { tripData } = useFormBuilder()
      expect(tripData.value.destinations).toHaveLength(0)
    })

    it('daysData starts empty', () => {
      const { daysData } = useFormBuilder()
      expect(daysData.value).toHaveLength(0)
    })
  })

  // -------------------------------------------------------------------------
  // setWizardStep
  // -------------------------------------------------------------------------

  describe('setWizardStep', () => {
    it('changes wizardStep to the given value', () => {
      const { wizardStep, setWizardStep } = useFormBuilder()
      setWizardStep('days')
      expect(wizardStep.value).toBe('days')
    })

    it('can navigate to each valid step', () => {
      const { wizardStep, setWizardStep } = useFormBuilder()

      for (const step of ['trip', 'days', 'items', 'review'] as const) {
        setWizardStep(step)
        expect(wizardStep.value).toBe(step)
      }
    })
  })

  // -------------------------------------------------------------------------
  // updateTrip
  // -------------------------------------------------------------------------

  describe('updateTrip', () => {
    it('merges partial fields into tripData', () => {
      const { tripData, updateTrip } = useFormBuilder()
      updateTrip({ start_date: '2026-04-01', end_date: '2026-04-10' })

      expect(tripData.value.start_date).toBe('2026-04-01')
      expect(tripData.value.end_date).toBe('2026-04-10')
    })

    it('auto-generates slug from name when slug is not in partial', () => {
      mockGenerateTripSlug.mockReturnValue('tokyo-trip')
      const { tripData, updateTrip } = useFormBuilder()

      updateTrip({ name: 'Tokyo Trip' })

      expect(mockGenerateTripSlug).toHaveBeenCalledWith('Tokyo Trip')
      expect(tripData.value.slug).toBe('tokyo-trip')
    })

    it('does not overwrite an explicit slug when name changes', () => {
      const { tripData, updateTrip } = useFormBuilder()

      updateTrip({ name: 'Tokyo Trip', slug: 'my-custom-slug' })

      // slug is explicitly provided, generateTripSlug should not be called
      expect(tripData.value.slug).toBe('my-custom-slug')
    })

    it('does not mutate the previous tripData reference', () => {
      const { tripData, updateTrip } = useFormBuilder()
      const before = tripData.value

      updateTrip({ name: 'Test' })

      expect(Object.is(tripData.value, before)).toBe(false)
    })

    it('preserves unchanged fields after partial update', () => {
      const { tripData, updateTrip } = useFormBuilder()
      updateTrip({ home_currency: 'SGD' })

      expect(tripData.value.status).toBe('planning')
    })
  })

  // -------------------------------------------------------------------------
  // addDestination / removeDestination
  // -------------------------------------------------------------------------

  describe('addDestination', () => {
    it('appends a destination to the list', () => {
      const { tripData, addDestination } = useFormBuilder()
      addDestination(makeDestination())

      expect(tripData.value.destinations).toHaveLength(1)
      expect(tripData.value.destinations[0].name).toBe('Tokyo')
    })

    it('appends multiple destinations in order', () => {
      const { tripData, addDestination } = useFormBuilder()
      addDestination(makeDestination({ name: 'Tokyo' }))
      addDestination(makeDestination({ name: 'Osaka' }))

      expect(tripData.value.destinations).toHaveLength(2)
      expect(tripData.value.destinations[1].name).toBe('Osaka')
    })

    it('does not mutate the previous destinations array', () => {
      const { tripData, addDestination } = useFormBuilder()
      const before = tripData.value.destinations

      addDestination(makeDestination())

      expect(Object.is(tripData.value.destinations, before)).toBe(false)
    })

    it('stores a copy of the destination (not the same reference)', () => {
      const { tripData, addDestination } = useFormBuilder()
      const dest = makeDestination()

      addDestination(dest)

      expect(Object.is(tripData.value.destinations[0], dest)).toBe(false)
    })
  })

  describe('removeDestination', () => {
    it('removes destination at the given index', () => {
      const { tripData, addDestination, removeDestination } = useFormBuilder()
      addDestination(makeDestination({ name: 'Tokyo' }))
      addDestination(makeDestination({ name: 'Osaka' }))

      removeDestination(0)

      expect(tripData.value.destinations).toHaveLength(1)
      expect(tripData.value.destinations[0].name).toBe('Osaka')
    })

    it('does not mutate the previous destinations array', () => {
      const { tripData, addDestination, removeDestination } = useFormBuilder()
      addDestination(makeDestination())
      const before = tripData.value.destinations

      removeDestination(0)

      expect(Object.is(tripData.value.destinations, before)).toBe(false)
    })
  })

  // -------------------------------------------------------------------------
  // addDay / removeDay
  // -------------------------------------------------------------------------

  describe('addDay', () => {
    it('appends a day with an auto-generated title', () => {
      const { daysData, addDay } = useFormBuilder()
      addDay()

      expect(daysData.value).toHaveLength(1)
      expect(daysData.value[0].title).toBe('Day 1')
    })

    it('appends days with sequential titles', () => {
      const { daysData, addDay } = useFormBuilder()
      addDay()
      addDay()
      addDay()

      expect(daysData.value[0].title).toBe('Day 1')
      expect(daysData.value[1].title).toBe('Day 2')
      expect(daysData.value[2].title).toBe('Day 3')
    })

    it('new day starts with empty items', () => {
      const { daysData, addDay } = useFormBuilder()
      addDay()

      expect(daysData.value[0].items).toHaveLength(0)
    })

    it('does not mutate the previous daysData array', () => {
      const { daysData, addDay } = useFormBuilder()
      const before = daysData.value

      addDay()

      expect(Object.is(daysData.value, before)).toBe(false)
    })
  })

  describe('removeDay', () => {
    it('removes the day at the given index', () => {
      const { daysData, addDay, removeDay } = useFormBuilder()
      addDay()
      addDay()

      removeDay(0)

      expect(daysData.value).toHaveLength(1)
      expect(daysData.value[0].title).toBe('Day 2')
    })

    it('does not mutate the previous daysData array', () => {
      const { daysData, addDay, removeDay } = useFormBuilder()
      addDay()
      const before = daysData.value

      removeDay(0)

      expect(Object.is(daysData.value, before)).toBe(false)
    })
  })

  // -------------------------------------------------------------------------
  // addItem / removeItem / updateItem
  // -------------------------------------------------------------------------

  describe('addItem', () => {
    it('appends an item to the specified day', () => {
      const { daysData, addDay, addItem } = useFormBuilder()
      addDay()

      addItem(0, makeItemInput())

      expect(daysData.value[0].items).toHaveLength(1)
      expect(daysData.value[0].items[0].name).toBe('Museum Visit')
    })

    it('assigns a generated ID to the item', () => {
      mockGenerateItemId.mockReturnValue('test-id-123')
      const { daysData, addDay, addItem } = useFormBuilder()
      addDay()

      addItem(0, makeItemInput({ name: 'Museum Visit' }))

      expect(daysData.value[0].items[0].id).toBe('test-id-123')
      expect(mockGenerateItemId).toHaveBeenCalledWith('Museum Visit')
    })

    it('does not affect other days', () => {
      const { daysData, addDay, addItem } = useFormBuilder()
      addDay()
      addDay()

      addItem(0, makeItemInput())

      expect(daysData.value[1].items).toHaveLength(0)
    })

    it('does not mutate the day or daysData array', () => {
      const { daysData, addDay, addItem } = useFormBuilder()
      addDay()
      const dayBefore = daysData.value[0]
      const arrayBefore = daysData.value

      addItem(0, makeItemInput())

      expect(Object.is(daysData.value, arrayBefore)).toBe(false)
      expect(Object.is(daysData.value[0], dayBefore)).toBe(false)
    })
  })

  describe('removeItem', () => {
    it('removes the item at the given index from the specified day', () => {
      const { daysData, addDay, addItem, removeItem } = useFormBuilder()
      addDay()
      addItem(0, makeItemInput({ name: 'A' }))
      addItem(0, makeItemInput({ name: 'B' }))

      removeItem(0, 0)

      expect(daysData.value[0].items).toHaveLength(1)
      expect(daysData.value[0].items[0].name).toBe('B')
    })

    it('does not mutate the daysData array', () => {
      const { daysData, addDay, addItem, removeItem } = useFormBuilder()
      addDay()
      addItem(0, makeItemInput())
      const before = daysData.value

      removeItem(0, 0)

      expect(Object.is(daysData.value, before)).toBe(false)
    })
  })

  describe('updateItem', () => {
    it('merges partial into the target item', () => {
      const { daysData, addDay, addItem, updateItem } = useFormBuilder()
      addDay()
      addItem(0, makeItemInput({ name: 'Original' }))

      updateItem(0, 0, { name: 'Updated', booked: true })

      expect(daysData.value[0].items[0].name).toBe('Updated')
      expect(daysData.value[0].items[0].booked).toBe(true)
    })

    it('preserves unchanged fields after partial update', () => {
      const { daysData, addDay, addItem, updateItem } = useFormBuilder()
      addDay()
      addItem(0, makeItemInput({ name: 'Original', time_start: '09:00' }))

      updateItem(0, 0, { name: 'Updated' })

      expect(daysData.value[0].items[0].time_start).toBe('09:00')
    })

    it('does not mutate the item or daysData array', () => {
      const { daysData, addDay, addItem, updateItem } = useFormBuilder()
      addDay()
      addItem(0, makeItemInput())
      const itemBefore = daysData.value[0].items[0]
      const arrayBefore = daysData.value

      updateItem(0, 0, { name: 'Updated' })

      expect(Object.is(daysData.value, arrayBefore)).toBe(false)
      expect(Object.is(daysData.value[0].items[0], itemBefore)).toBe(false)
    })
  })

  // -------------------------------------------------------------------------
  // Immutability: original refs are not mutated
  // -------------------------------------------------------------------------

  describe('immutability', () => {
    it('tripData ref is always replaced, never mutated in place', () => {
      const { tripData, updateTrip } = useFormBuilder()
      const refs: object[] = []

      updateTrip({ name: 'A' })
      refs.push(tripData.value)
      updateTrip({ name: 'B' })
      refs.push(tripData.value)

      expect(Object.is(refs[0], refs[1])).toBe(false)
    })

    it('daysData ref is always replaced, never mutated in place', () => {
      const { daysData, addDay } = useFormBuilder()
      addDay()
      const before = daysData.value

      addDay()

      expect(Object.is(daysData.value, before)).toBe(false)
    })
  })

  // -------------------------------------------------------------------------
  // serialize
  // -------------------------------------------------------------------------

  describe('serialize', () => {
    it('calls serializeFolder and returns its result', () => {
      const expected = new Map([['trip.trkip', 'content']])
      mockSerializeFolder.mockReturnValue(expected)

      const { updateTrip, serialize } = useFormBuilder()
      updateTrip({
        name: 'Tokyo Trip',
        start_date: '2026-04-01',
        end_date: '2026-04-10',
      })

      const result = serialize()

      expect(mockSerializeFolder).toHaveBeenCalledOnce()
      expect(result).toBe(expected)
    })

    it('passes a TripFolder with days derived from daysData', () => {
      mockSerializeFolder.mockReturnValue(new Map())
      const { updateTrip, addDay, addItem, serialize } = useFormBuilder()
      updateTrip({
        name: 'Trip',
        start_date: '2026-04-01',
        end_date: '2026-04-03',
      })
      addDay()
      addItem(0, makeItemInput())

      serialize()

      const folder = (mockSerializeFolder.mock.calls[0] as unknown[])[0] as {
        days: unknown[]
      }
      expect(folder.days).toHaveLength(1)
    })

    it('uses existing slug if set, without calling generateTripSlug again', () => {
      mockSerializeFolder.mockReturnValue(new Map())
      mockGenerateTripSlug.mockReturnValue('auto-slug')
      const { updateTrip, serialize } = useFormBuilder()

      updateTrip({ name: 'Trip', slug: 'manual-slug' })
      mockGenerateTripSlug.mockClear()

      serialize()

      const folder = (mockSerializeFolder.mock.calls[0] as unknown[])[0] as {
        trip: { slug: string }
      }
      expect(folder.trip.slug).toBe('manual-slug')
      // generateTripSlug should not have been called during serialize (slug already set)
      expect(mockGenerateTripSlug).not.toHaveBeenCalled()
    })
  })

  // -------------------------------------------------------------------------
  // canAdvance computed
  // -------------------------------------------------------------------------

  describe('canAdvance computed', () => {
    it('is true on trip step when all required fields are populated', () => {
      const { canAdvance, updateTrip } = useFormBuilder()
      updateTrip({
        name: 'Tokyo Trip',
        start_date: '2026-04-01',
        end_date: '2026-04-10',
        home_currency: 'SGD',
      })

      expect(canAdvance.value).toBe(true)
    })

    it('is false on trip step when a required field is empty', () => {
      const { canAdvance, updateTrip } = useFormBuilder()
      updateTrip({
        name: 'Tokyo Trip',
        start_date: '2026-04-01',
        // end_date left empty — one missing field should block advancement
      })

      expect(canAdvance.value).toBe(false)
    })

    it('is true on non-trip steps by design (permissive default)', () => {
      const { canAdvance, setWizardStep } = useFormBuilder()
      // wizardStep defaults to 'trip' — advance to 'days'
      setWizardStep('days')

      expect(canAdvance.value).toBe(true)
    })
  })

  // -------------------------------------------------------------------------
  // reset
  // -------------------------------------------------------------------------

  describe('reset', () => {
    it('restores wizardStep to "trip"', () => {
      const { wizardStep, setWizardStep, reset } = useFormBuilder()
      setWizardStep('review')

      reset()

      expect(wizardStep.value).toBe('trip')
    })

    it('clears tripData back to defaults', () => {
      const { tripData, updateTrip, reset } = useFormBuilder()
      updateTrip({ name: 'Tokyo Trip', start_date: '2026-04-01' })

      reset()

      expect(tripData.value.name).toBe('')
      expect(tripData.value.start_date).toBe('')
    })

    it('clears daysData', () => {
      const { daysData, addDay, reset } = useFormBuilder()
      addDay()
      addDay()

      reset()

      expect(daysData.value).toHaveLength(0)
    })
  })
})
