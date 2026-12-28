import { PlainError } from '@/domains/trip-data/services/plain-error'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import type { BudgetPlanRepository } from '@/domains/budget/repositories/BudgetPlanRepository'
import type { BudgetCategoryRepository } from '@/domains/budget/repositories/BudgetCategoryRepository'
import type { BookingBudgetOverrideRepository } from '@/domains/budget/repositories/BookingBudgetOverrideRepository'
import type { ExchangeRateCacheRepository } from '@/domains/budget/repositories/ExchangeRateCacheRepository'
import type { BookingRepository } from '@/domains/booking/repositories/BookingRepository'
import type { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { currencyDecimals, toCurrencyCode } from '@/shared/currency-options'
import { CurrencyService } from './CurrencyService'
import { BudgetPlanRepository as BudgetPlanRepo } from '@/domains/budget/repositories/BudgetPlanRepository'
import { BudgetCategoryRepository as BudgetCategoryRepo } from '@/domains/budget/repositories/BudgetCategoryRepository'
import { BookingBudgetOverrideRepository as BookingBudgetOverrideRepo } from '@/domains/budget/repositories/BookingBudgetOverrideRepository'
import { ExchangeRateCacheRepository as ExchangeRateCacheRepo } from '@/domains/budget/repositories/ExchangeRateCacheRepository'
import { BookingRepository as BookingRepo } from '@/domains/booking/repositories/BookingRepository'
import { TripRepository as TripRepo } from '@/domains/trip/repositories/TripRepository'
import {
  BUDGET_CATEGORIES,
  inferCategoryFromBookingType,
  type BudgetCategory,
} from '@/domains/budget/models/budget-types'
import {
  generateBudgetPlanId,
  generateBudgetCategoryId,
} from '@/domains/budget/models/ids'
import type {
  PersistedBudgetPlan,
  PersistedBudgetCategory,
  BudgetPlanInput,
  BookingBudgetOverrideInput,
  BudgetSummary,
  SkippedBooking,
} from '@/domains/budget/models/persisted'

function tripLengthInDays(startDate: string, endDate: string): number {
  const start = new Date(startDate)
  const end = new Date(endDate)
  const diffMs = end.getTime() - start.getTime()
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24))
  // Negative diff means invalid/reversed date range — treat as no duration
  if (diffDays < 0) return 0
  return diffDays + 1
}

function makeZeroActual(): Record<BudgetCategory, number> {
  return { flights: 0, hotels: 0, food: 0, activities: 0, misc: 0 }
}

function makeZeroAllocated(): Record<BudgetCategory, number> {
  return { flights: 0, hotels: 0, food: 0, activities: 0, misc: 0 }
}

export class BudgetService {
  private readonly planRepo: BudgetPlanRepository
  private readonly categoryRepo: BudgetCategoryRepository
  private readonly overrideRepo: BookingBudgetOverrideRepository
  private readonly bookingRepo: BookingRepository
  private readonly tripRepo: TripRepository
  readonly currency: CurrencyService

  constructor(
    planRepo: BudgetPlanRepository,
    categoryRepo: BudgetCategoryRepository,
    overrideRepo: BookingBudgetOverrideRepository,
    rateRepo: ExchangeRateCacheRepository,
    bookingRepo: BookingRepository,
    tripRepo: TripRepository,
    currencyService?: CurrencyService,
  ) {
    this.planRepo = planRepo
    this.categoryRepo = categoryRepo
    this.overrideRepo = overrideRepo
    this.bookingRepo = bookingRepo
    this.tripRepo = tripRepo
    this.currency = currencyService ?? new CurrencyService(rateRepo)
  }

  static fromDb(db: ISqliteAdapter): BudgetService {
    const rateRepo = new ExchangeRateCacheRepo(db)
    return new BudgetService(
      new BudgetPlanRepo(db),
      new BudgetCategoryRepo(db),
      new BookingBudgetOverrideRepo(db),
      rateRepo,
      new BookingRepo(db),
      new TripRepo(db),
      new CurrencyService(rateRepo),
    )
  }

  async computeSummary(tripId: string): Promise<BudgetSummary> {
    const plan = await this.planRepo.findByTripId(tripId)

    if (!plan) {
      return {
        total: 0,
        allocated: makeZeroAllocated(),
        actual: makeZeroActual(),
        remaining: 0,
        dailyBurnRate: 0,
        homeCurrency: 'USD',
        hasStaleRates: false,
        ratesFetchedAt: null,
        skippedBookingIds: [],
        skippedBookings: [],
      }
    }

    const homeCurrency = toCurrencyCode(plan.home_currency)
    const categories = await this.categoryRepo.findByPlanId(plan.id)
    const bookings = await this.bookingRepo.findByTripId(tripId)

    const allocated = makeZeroAllocated()
    for (const cat of categories) {
      allocated[cat.category] = cat.allocated_amount
    }

    const actual = makeZeroActual()
    let hasStaleRates = false
    let ratesFetchedAt: string | null = null
    const skippedBookings: SkippedBooking[] = []

    for (const booking of bookings) {
      const override = await this.overrideRepo.findByBookingId(booking.id)

      if (override && override.excluded === 1) continue

      const effectiveCategory: BudgetCategory =
        override?.override_category ??
        inferCategoryFromBookingType(booking.type)

      if (!booking.cost_amount || booking.cost_amount === 0) continue

      const from = toCurrencyCode(booking.cost_currency || homeCurrency)
      const result = await this.currency.convert(
        booking.cost_amount,
        from,
        homeCurrency,
      )

      if (result.missing) {
        skippedBookings.push({
          id: booking.id,
          name: booking.name,
          amount: booking.cost_amount,
          currency: from,
        })
        continue
      }

      if (result.stale) hasStaleRates = true
      if (
        result.fetchedAt &&
        (!ratesFetchedAt || result.fetchedAt < ratesFetchedAt)
      ) {
        ratesFetchedAt = result.fetchedAt
      }

      actual[effectiveCategory] =
        (actual[effectiveCategory] ?? 0) + result.value
    }

    const trip = await this.tripRepo.findById(tripId)
    let dailyBurnRate = 0
    if (trip && trip.start_date && trip.end_date) {
      const days = tripLengthInDays(trip.start_date, trip.end_date)
      const discretionary =
        (allocated['food'] ?? 0) +
        (allocated['activities'] ?? 0) +
        (allocated['misc'] ?? 0)
      dailyBurnRate = days > 0 ? discretionary / days : 0
    }

    const totalActual = Object.values(actual).reduce((sum, v) => sum + v, 0)
    const remaining = plan.total_amount - totalActual

    return {
      total: plan.total_amount,
      allocated,
      actual,
      remaining,
      dailyBurnRate,
      homeCurrency,
      hasStaleRates,
      ratesFetchedAt,
      skippedBookingIds: skippedBookings.map((booking) => booking.id),
      skippedBookings,
    }
  }

  /**
   * Gets new exchange rates when a booking of this trip needs them and the saved
   * ones are old or missing. Returns true when the sums can change.
   */
  async updateRates(tripId: string): Promise<boolean> {
    const plan = await this.planRepo.findByTripId(tripId)
    if (!plan) return false
    const homeCurrency = toCurrencyCode(plan.home_currency)
    const bookings = await this.bookingRepo.findByTripId(tripId)
    const needsRates = bookings.some(
      ({ cost_amount, cost_currency }) =>
        cost_amount &&
        cost_currency &&
        toCurrencyCode(cost_currency) !== homeCurrency,
    )
    if (!needsRates || !(await this.currency.needsRefresh())) return false
    return this.currency.refreshRates()
  }

  /** Saves nothing when an amount has no exchange rate. */
  async createPlan(input: BudgetPlanInput): Promise<PersistedBudgetPlan> {
    const allocated = await this.#convertAllocations(input)
    const id = generateBudgetPlanId(input.tripId)
    const now = new Date().toISOString()
    const plan = {
      id,
      trip_id: input.tripId,
      home_currency: input.homeCurrency,
      total_amount: input.totalAmount,
      created_at: now,
      updated_at: now,
    }
    const categories = BUDGET_CATEGORIES.map((category) => ({
      id: generateBudgetCategoryId(id, category),
      plan_id: id,
      category,
      allocated_amount: allocated[category],
      currency: input.homeCurrency,
    }))
    return this.planRepo.createWithCategories(plan, categories)
  }

  /** Saves nothing when an amount has no exchange rate. */
  async updatePlan(
    planId: string,
    input: BudgetPlanInput,
  ): Promise<PersistedBudgetPlan> {
    const allocated = await this.#convertAllocations(input)
    const existing = await this.planRepo.findById(planId)
    if (!existing) {
      throw new PlainError('This budget is gone. Reload the page.')
    }
    const plan = {
      ...existing,
      home_currency: input.homeCurrency,
      total_amount: input.totalAmount,
      updated_at: new Date().toISOString(),
    }
    const categories = BUDGET_CATEGORIES.map((category) => ({
      id: generateBudgetCategoryId(planId, category),
      plan_id: planId,
      category,
      allocated_amount: allocated[category],
      currency: input.homeCurrency,
    }))
    await this.planRepo.updateWithCategories(plan, categories)
    return plan
  }

  async updateAllocation(
    planId: string,
    category: BudgetCategory,
    amount: number,
    currency: string,
  ): Promise<void> {
    const plan = await this.planRepo.findById(planId)
    const homeCurrency = plan?.home_currency ?? currency

    await this.categoryRepo.upsert({
      id: generateBudgetCategoryId(planId, category),
      plan_id: planId,
      category,
      allocated_amount: await this.#toHomeCurrency(
        amount,
        currency,
        homeCurrency,
      ),
      currency: homeCurrency,
    })
  }

  async #convertAllocations({
    allocations,
    allocationCurrencies,
    homeCurrency,
  }: BudgetPlanInput): Promise<Record<BudgetCategory, number>> {
    const amounts = BUDGET_CATEGORIES.map((category) => ({
      category,
      amount: allocations?.[category] ?? 0,
      currency: allocationCurrencies?.[category] ?? homeCurrency,
    }))
    const needsRates = amounts.some(
      ({ amount, currency }) =>
        amount > 0 && toCurrencyCode(currency) !== toCurrencyCode(homeCurrency),
    )
    if (needsRates && (await this.currency.needsRefresh())) {
      await this.currency.refreshRates()
    }

    const entries: [BudgetCategory, number][] = []
    for (const { category, amount, currency } of amounts) {
      entries.push([
        category,
        await this.#toHomeCurrency(amount, currency, homeCurrency),
      ])
    }
    return { ...makeZeroAllocated(), ...Object.fromEntries(entries) }
  }

  async #toHomeCurrency(
    amount: number,
    from: string,
    homeCurrency: string,
  ): Promise<number> {
    if (amount === 0 || toCurrencyCode(from) === toCurrencyCode(homeCurrency)) {
      return amount
    }
    const { value, missing } = await this.currency.convert(
      amount,
      from,
      homeCurrency,
    )
    if (missing) {
      throw new PlainError(
        `Tabiki has no exchange rate for ${toCurrencyCode(from)}. Write the amount in ${toCurrencyCode(homeCurrency)}, or try again with a signal.`,
      )
    }
    return Number(value.toFixed(currencyDecimals(homeCurrency)))
  }

  async setBookingOverride(input: BookingBudgetOverrideInput): Promise<void> {
    // A booking ID alone resets both choices. A single edit keeps the other.
    const { excluded, overrideCategory } =
      input.excluded === undefined && input.overrideCategory === undefined
        ? { excluded: false, overrideCategory: null }
        : input
    await this.overrideRepo.upsert({
      booking_id: input.bookingId,
      excluded: excluded === undefined ? undefined : Number(excluded),
      override_category: overrideCategory,
      updated_at: new Date().toISOString(),
    })
  }

  async deletePlan(planId: string): Promise<void> {
    // booking_budget_overrides cascade from bookings(id), not budget_plans(id).
    // They persist intentionally across plan deletion — they represent per-booking
    // user preferences (excluded flag, category override) and remain valid if the
    // user creates a new plan for the same trip.
    await this.planRepo.delete(planId)
  }

  async getPlanForTrip(tripId: string): Promise<PersistedBudgetPlan | null> {
    return this.planRepo.findByTripId(tripId)
  }

  async getCategoriesForPlan(
    planId: string,
  ): Promise<PersistedBudgetCategory[]> {
    return this.categoryRepo.findByPlanId(planId)
  }
}
