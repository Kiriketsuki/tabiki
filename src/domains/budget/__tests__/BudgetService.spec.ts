import { describe, it, expect, vi } from 'vitest'
import { BudgetService } from '../services/BudgetService'
import type { BudgetPlanRepository } from '../repositories/BudgetPlanRepository'
import type { BudgetCategoryRepository } from '../repositories/BudgetCategoryRepository'
import type { BookingBudgetOverrideRepository } from '../repositories/BookingBudgetOverrideRepository'
import type { ExchangeRateCacheRepository } from '../repositories/ExchangeRateCacheRepository'
import type { BookingRepository } from '@/domains/booking/repositories/BookingRepository'
import type { TripRepository } from '@/domains/trip/repositories/TripRepository'
import type { CurrencyService } from '../services/CurrencyService'
import type {
  PersistedBudgetPlan,
  PersistedBudgetCategory,
  PersistedBookingBudgetOverride,
  PersistedExchangeRateCache,
} from '../models/persisted'
import type { PersistedBooking } from '@/domains/booking/models/persisted'
import type { PersistedTrip } from '@/domains/trip/models/persisted'
import type { ConversionResult } from '../services/CurrencyService'

function makePlan(
  overrides: Partial<PersistedBudgetPlan> = {},
): PersistedBudgetPlan {
  return {
    id: 'budget-test-plan-abcd',
    trip_id: 'trip-abc',
    home_currency: 'SGD',
    total_amount: 5000,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function makeCategory(
  category: PersistedBudgetCategory['category'],
  amount: number,
): PersistedBudgetCategory {
  return {
    id: `budget-test-plan-abcd-${category}`,
    plan_id: 'budget-test-plan-abcd',
    category,
    allocated_amount: amount,
    currency: 'SGD',
  }
}

function makeBooking(
  overrides: Partial<PersistedBooking> = {},
): PersistedBooking {
  return {
    id: 'booking-1',
    trip_id: 'trip-abc',
    type: 'flight',
    status: 'confirmed',
    name: 'Test Flight',
    cost_amount: 500,
    cost_currency: 'SGD',
    details: { custom_fields: {} },
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function makeTrip(startDate: string, endDate: string): PersistedTrip {
  return {
    id: 'trip-abc',
    slug: 'trip-abc',
    format_version: '1.0',
    name: 'Test Trip',
    start_date: startDate,
    end_date: endDate,
    home_currency: 'SGD',
    status: 'planning',
    body: '',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  }
}

function makeDeps(
  overrides: {
    plan?: PersistedBudgetPlan | null
    categories?: PersistedBudgetCategory[]
    bookings?: PersistedBooking[]
    overrides?: Record<string, PersistedBookingBudgetOverride | null>
    trip?: PersistedTrip | null
    convertResult?:
      | ConversionResult
      | ((amount: number, from: string, to: string) => ConversionResult)
    cachedRates?: PersistedExchangeRateCache[]
    isStale?: boolean
  } = {},
) {
  const plan = overrides.plan !== undefined ? overrides.plan : makePlan()
  const categories = overrides.categories ?? []
  const bookings = overrides.bookings ?? []
  const overrideMap = overrides.overrides ?? {}
  const trip =
    overrides.trip !== undefined
      ? overrides.trip
      : makeTrip('2026-07-10', '2026-07-17')
  const defaultConvert: ConversionResult = {
    value: 500,
    stale: false,
    missing: false,
  }

  const planRepo = {
    findByTripId: vi.fn().mockResolvedValue(plan),
    findById: vi.fn().mockResolvedValue(plan),
    createWithCategories: vi
      .fn()
      .mockImplementation((e: PersistedBudgetPlan) => e),
    update: vi.fn(),
    upsert: vi.fn(),
  } as unknown as BudgetPlanRepository

  const categoryRepo = {
    findByPlanId: vi.fn().mockResolvedValue(categories),
    upsert: vi.fn().mockResolvedValue(undefined),
  } as unknown as BudgetCategoryRepository

  const overrideRepo = {
    findByBookingId: vi
      .fn()
      .mockImplementation((id: string) => overrideMap[id] ?? null),
    upsert: vi.fn().mockResolvedValue(undefined),
  } as unknown as BookingBudgetOverrideRepository

  const rateRepo = {
    findAllForBase: vi.fn().mockResolvedValue(overrides.cachedRates ?? []),
  } as unknown as ExchangeRateCacheRepository

  const bookingRepo = {
    findByTripId: vi.fn().mockResolvedValue(bookings),
  } as unknown as BookingRepository

  const tripRepo = {
    findById: vi.fn().mockResolvedValue(trip),
  } as unknown as TripRepository

  const currencyService = {
    convert: vi
      .fn()
      .mockImplementation((amount: number, from: string, to: string) => {
        if (typeof overrides.convertResult === 'function') {
          return overrides.convertResult(amount, from, to)
        }
        return overrides.convertResult ?? defaultConvert
      }),
    isStale: vi.fn().mockReturnValue(overrides.isStale ?? false),
  } as unknown as CurrencyService

  return {
    planRepo,
    categoryRepo,
    overrideRepo,
    rateRepo,
    bookingRepo,
    tripRepo,
    currencyService,
  }
}

describe('BudgetService', () => {
  describe('computeSummary()', () => {
    it('returns zero-summary when no plan exists', async () => {
      const deps = makeDeps({ plan: null })
      const svc = new BudgetService(
        deps.planRepo,
        deps.categoryRepo,
        deps.overrideRepo,
        deps.rateRepo,
        deps.bookingRepo,
        deps.tripRepo,
        deps.currencyService,
      )
      const summary = await svc.computeSummary('trip-abc')
      expect(summary.total).toBe(0)
      expect(summary.remaining).toBe(0)
      expect(summary.dailyBurnRate).toBe(0)
      expect(summary.homeCurrency).toBe('USD')
      expect(summary.skippedBookingIds).toEqual([])
    })

    it('accumulates booking costs into the correct category', async () => {
      const deps = makeDeps({
        bookings: [makeBooking({ type: 'flight', cost_amount: 500 })],
        convertResult: { value: 500, stale: false, missing: false },
      })
      const svc = new BudgetService(
        deps.planRepo,
        deps.categoryRepo,
        deps.overrideRepo,
        deps.rateRepo,
        deps.bookingRepo,
        deps.tripRepo,
        deps.currencyService,
      )
      const summary = await svc.computeSummary('trip-abc')
      expect(summary.actual['flights']).toBeCloseTo(500)
    })

    it('respects excluded = 1 override and skips the booking', async () => {
      const override: PersistedBookingBudgetOverride = {
        booking_id: 'booking-1',
        excluded: 1,
        override_category: null,
        updated_at: '2026-01-01T00:00:00.000Z',
      }
      const deps = makeDeps({
        bookings: [makeBooking({ cost_amount: 500 })],
        overrides: { 'booking-1': override },
      })
      const svc = new BudgetService(
        deps.planRepo,
        deps.categoryRepo,
        deps.overrideRepo,
        deps.rateRepo,
        deps.bookingRepo,
        deps.tripRepo,
        deps.currencyService,
      )
      const summary = await svc.computeSummary('trip-abc')
      expect(summary.actual['flights']).toBe(0)
      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(vi.mocked(deps.currencyService.convert)).not.toHaveBeenCalled()
    })

    it('respects override_category', async () => {
      const override: PersistedBookingBudgetOverride = {
        booking_id: 'booking-1',
        excluded: 0,
        override_category: 'food',
        updated_at: '2026-01-01T00:00:00.000Z',
      }
      const deps = makeDeps({
        bookings: [makeBooking({ type: 'flight', cost_amount: 200 })],
        overrides: { 'booking-1': override },
        convertResult: { value: 200, stale: false, missing: false },
      })
      const svc = new BudgetService(
        deps.planRepo,
        deps.categoryRepo,
        deps.overrideRepo,
        deps.rateRepo,
        deps.bookingRepo,
        deps.tripRepo,
        deps.currencyService,
      )
      const summary = await svc.computeSummary('trip-abc')
      expect(summary.actual['food']).toBeCloseTo(200)
      expect(summary.actual['flights']).toBe(0)
    })

    it('adds booking to skippedBookingIds when rate is missing', async () => {
      const deps = makeDeps({
        bookings: [makeBooking({ cost_amount: 500 })],
        convertResult: { value: 0, stale: false, missing: true },
      })
      const svc = new BudgetService(
        deps.planRepo,
        deps.categoryRepo,
        deps.overrideRepo,
        deps.rateRepo,
        deps.bookingRepo,
        deps.tripRepo,
        deps.currencyService,
      )
      const summary = await svc.computeSummary('trip-abc')
      expect(summary.skippedBookingIds).toContain('booking-1')
    })

    it('sets hasStaleRates = true when any conversion is stale', async () => {
      const deps = makeDeps({
        bookings: [makeBooking({ cost_amount: 500 })],
        convertResult: { value: 500, stale: true, missing: false },
      })
      const svc = new BudgetService(
        deps.planRepo,
        deps.categoryRepo,
        deps.overrideRepo,
        deps.rateRepo,
        deps.bookingRepo,
        deps.tripRepo,
        deps.currencyService,
      )
      const summary = await svc.computeSummary('trip-abc')
      expect(summary.hasStaleRates).toBe(true)
    })

    it('ignores the age of saved rates that no booking uses', async () => {
      const deps = makeDeps({
        bookings: [makeBooking({ cost_amount: 500, cost_currency: 'SGD' })],
        convertResult: { value: 500, stale: false, missing: false },
        cachedRates: [
          {
            base_currency: 'SGD',
            target_currency: 'USD',
            rate: 0.74,
            fetched_at: '2026-01-01T00:00:00.000Z',
          },
        ],
        isStale: true,
      })
      const svc = new BudgetService(
        deps.planRepo,
        deps.categoryRepo,
        deps.overrideRepo,
        deps.rateRepo,
        deps.bookingRepo,
        deps.tripRepo,
        deps.currencyService,
      )
      const summary = await svc.computeSummary('trip-abc')
      expect(summary.hasStaleRates).toBe(false)
      expect(summary.ratesFetchedAt).toBeNull()
    })

    it('computes daily burn rate: food=560, activities=560, misc=140, 8 days → 157.5', async () => {
      // 560+560+140 = 1260, Jul 10–17 inclusive = 8 days, 1260/8 = 157.5
      const deps = makeDeps({
        categories: [
          makeCategory('food', 560),
          makeCategory('activities', 560),
          makeCategory('misc', 140),
        ],
        trip: makeTrip('2026-07-10', '2026-07-17'),
      })
      const svc = new BudgetService(
        deps.planRepo,
        deps.categoryRepo,
        deps.overrideRepo,
        deps.rateRepo,
        deps.bookingRepo,
        deps.tripRepo,
        deps.currencyService,
      )
      const summary = await svc.computeSummary('trip-abc')
      expect(summary.dailyBurnRate).toBeCloseTo(157.5)
    })

    it('computes daily burn rate for single-day trip', async () => {
      const deps = makeDeps({
        categories: [
          makeCategory('food', 100),
          makeCategory('activities', 50),
          makeCategory('misc', 50),
        ],
        trip: makeTrip('2026-07-10', '2026-07-10'),
      })
      const svc = new BudgetService(
        deps.planRepo,
        deps.categoryRepo,
        deps.overrideRepo,
        deps.rateRepo,
        deps.bookingRepo,
        deps.tripRepo,
        deps.currencyService,
      )
      const summary = await svc.computeSummary('trip-abc')
      expect(summary.dailyBurnRate).toBeCloseTo(200)
    })

    it('returns dailyBurnRate of 0 when no discretionary allocations', async () => {
      const deps = makeDeps({
        categories: [makeCategory('flights', 3000)],
      })
      const svc = new BudgetService(
        deps.planRepo,
        deps.categoryRepo,
        deps.overrideRepo,
        deps.rateRepo,
        deps.bookingRepo,
        deps.tripRepo,
        deps.currencyService,
      )
      const summary = await svc.computeSummary('trip-abc')
      expect(summary.dailyBurnRate).toBe(0)
    })
  })

  describe('createPlan()', () => {
    it('creates a plan row and 5 category rows', async () => {
      const deps = makeDeps()
      const svc = new BudgetService(
        deps.planRepo,
        deps.categoryRepo,
        deps.overrideRepo,
        deps.rateRepo,
        deps.bookingRepo,
        deps.tripRepo,
        deps.currencyService,
      )
      const plan = await svc.createPlan({
        tripId: 'trip-abc',
        homeCurrency: 'SGD',
        totalAmount: 10000,
        allocations: { food: 500 },
      })
      expect(plan.trip_id).toBe('trip-abc')
      // eslint-disable-next-line @typescript-eslint/unbound-method
      const save = vi.mocked(deps.planRepo.createWithCategories)
      expect(save).toHaveBeenCalledTimes(1)
      const categories = save.mock.calls[0][1]
      expect(categories).toHaveLength(5)
      expect(
        categories.find((c) => c.category === 'food')?.allocated_amount,
      ).toBe(500)
    })

    it('propagates repository errors from createPlan', async () => {
      const deps = makeDeps()
      ;(
        deps.planRepo.createWithCategories as ReturnType<typeof vi.fn>
      ).mockRejectedValueOnce(new Error('DB write failed'))
      const svc = new BudgetService(
        deps.planRepo,
        deps.categoryRepo,
        deps.overrideRepo,
        deps.rateRepo,
        deps.bookingRepo,
        deps.tripRepo,
        deps.currencyService,
      )
      await expect(
        svc.createPlan({
          tripId: 'trip-abc',
          homeCurrency: 'SGD',
          totalAmount: 1000,
        }),
      ).rejects.toThrow('DB write failed')
    })
  })

  describe('computeSummary() — error paths', () => {
    it('propagates repository errors from computeSummary', async () => {
      const deps = makeDeps()
      ;(
        deps.planRepo.findByTripId as ReturnType<typeof vi.fn>
      ).mockRejectedValueOnce(new Error('DB read failed'))
      const svc = new BudgetService(
        deps.planRepo,
        deps.categoryRepo,
        deps.overrideRepo,
        deps.rateRepo,
        deps.bookingRepo,
        deps.tripRepo,
        deps.currencyService,
      )
      await expect(svc.computeSummary('trip-abc')).rejects.toThrow(
        'DB read failed',
      )
    })
  })

  describe('deletePlan()', () => {
    it('delegates to planRepo.delete', async () => {
      const deps = makeDeps()
      ;(
        deps.planRepo as unknown as Record<string, ReturnType<typeof vi.fn>>
      ).delete = vi.fn().mockResolvedValue(undefined)
      const svc = new BudgetService(
        deps.planRepo,
        deps.categoryRepo,
        deps.overrideRepo,
        deps.rateRepo,
        deps.bookingRepo,
        deps.tripRepo,
        deps.currencyService,
      )
      await svc.deletePlan('budget-test-plan-abcd')
      expect(
        (deps.planRepo as unknown as Record<string, ReturnType<typeof vi.fn>>)
          .delete,
      ).toHaveBeenCalledWith('budget-test-plan-abcd')
    })

    it('propagates repository errors from deletePlan', async () => {
      const deps = makeDeps()
      ;(
        deps.planRepo as unknown as Record<string, ReturnType<typeof vi.fn>>
      ).delete = vi.fn().mockRejectedValueOnce(new Error('DB delete failed'))
      const svc = new BudgetService(
        deps.planRepo,
        deps.categoryRepo,
        deps.overrideRepo,
        deps.rateRepo,
        deps.bookingRepo,
        deps.tripRepo,
        deps.currencyService,
      )
      await expect(svc.deletePlan('budget-test-plan-abcd')).rejects.toThrow(
        'DB delete failed',
      )
    })
  })

  describe('updateAllocation()', () => {
    it('converts to home currency when rate exists', async () => {
      const deps = makeDeps({
        convertResult: { value: 370, stale: false, missing: false },
      })
      const svc = new BudgetService(
        deps.planRepo,
        deps.categoryRepo,
        deps.overrideRepo,
        deps.rateRepo,
        deps.bookingRepo,
        deps.tripRepo,
        deps.currencyService,
      )
      await svc.updateAllocation('budget-test-plan-abcd', 'flights', 500, 'USD')
      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(vi.mocked(deps.categoryRepo.upsert)).toHaveBeenCalledWith(
        expect.objectContaining({ allocated_amount: 370, currency: 'SGD' }),
      )
    })

    it('stores raw input amount when no exchange rate is cached', async () => {
      // Intentional graceful degradation: if no rate is cached, the raw foreign
      // amount is stored in home-currency units. The user can refresh rates and
      // re-enter the allocation to apply conversion.
      const deps = makeDeps({
        convertResult: { value: 0, stale: false, missing: true },
      })
      const svc = new BudgetService(
        deps.planRepo,
        deps.categoryRepo,
        deps.overrideRepo,
        deps.rateRepo,
        deps.bookingRepo,
        deps.tripRepo,
        deps.currencyService,
      )
      await svc.updateAllocation('budget-test-plan-abcd', 'flights', 500, 'USD')
      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(vi.mocked(deps.categoryRepo.upsert)).toHaveBeenCalledWith(
        expect.objectContaining({ allocated_amount: 500 }),
      )
    })

    it('stores amount as-is when currency matches home currency', async () => {
      const deps = makeDeps()
      const svc = new BudgetService(
        deps.planRepo,
        deps.categoryRepo,
        deps.overrideRepo,
        deps.rateRepo,
        deps.bookingRepo,
        deps.tripRepo,
        deps.currencyService,
      )
      await svc.updateAllocation('budget-test-plan-abcd', 'flights', 500, 'SGD')
      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(vi.mocked(deps.currencyService.convert)).not.toHaveBeenCalled()
      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(vi.mocked(deps.categoryRepo.upsert)).toHaveBeenCalledWith(
        expect.objectContaining({ allocated_amount: 500 }),
      )
    })
  })

  describe('setBookingOverride()', () => {
    it('upserts an override row', async () => {
      const deps = makeDeps()
      const svc = new BudgetService(
        deps.planRepo,
        deps.categoryRepo,
        deps.overrideRepo,
        deps.rateRepo,
        deps.bookingRepo,
        deps.tripRepo,
        deps.currencyService,
      )
      await svc.setBookingOverride({
        bookingId: 'booking-1',
        excluded: true,
        overrideCategory: 'food',
      })
      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(vi.mocked(deps.overrideRepo.upsert)).toHaveBeenCalledTimes(1)
      const arg = (deps.overrideRepo.upsert as ReturnType<typeof vi.fn>).mock
        .calls[0][0]
      expect(arg.booking_id).toBe('booking-1')
      expect(arg.excluded).toBe(1)
      expect(arg.override_category).toBe('food')
    })
  })
})
