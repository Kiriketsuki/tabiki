import { Given, Then, When } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { BudgetService } from '@/domains/budget/services/BudgetService'
import type { BudgetCategory } from '@/domains/budget/models/budget-types'
import type { BudgetSummary } from '@/domains/budget/models/persisted'

interface BudgetWorld {
  db: ISqliteAdapter
  budgetService: BudgetService
  currentTripId: string
  currentPlanId: string
  currentBookingId: string
  lastComputedSummary: BudgetSummary
}

Given(
  'a budget plan for {string} with {string} allocated to flights',
  async function (tripName: string, amount: string) {
    const world = this as unknown as BudgetWorld
    const tripId = tripName.toLowerCase().replace(/\s+/g, '-')
    const plan = await world.budgetService.createPlan({
      tripId,
      homeCurrency: 'SGD',
      totalAmount: Number(amount),
      allocations: { flights: Number(amount) },
    })
    world.currentPlanId = plan.id
  },
)

When(
  'I add a flight booking {string} with cost {string} JPY',
  async function (name: string, cost: string) {
    const world = this as unknown as BudgetWorld
    const bookingId = `booking-${name.replace(/\s+/g, '-').toLowerCase()}`
    await world.db.execute(
      `INSERT INTO bookings (id, trip_id, type, status, name, cost_amount, cost_currency, extra_fields, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        bookingId,
        world.currentTripId,
        'flight',
        'confirmed',
        name,
        Number(cost),
        'JPY',
        '{}',
        new Date().toISOString(),
        new Date().toISOString(),
      ],
    )
    world.currentBookingId = bookingId
  },
)

Then(
  'the budget summary shows {string} SGD actual for flights',
  async function (expected: string) {
    const world = this as unknown as BudgetWorld
    const summary = await world.budgetService.computeSummary(
      world.currentTripId,
    )
    world.lastComputedSummary = summary as unknown as BudgetSummary
    expect(Math.round(summary.actual.flights)).toBe(Number(expected))
  },
)

Then('the booking card shows a green pill {string}', function (pill: string) {
  // Service-layer proxy: verify the remaining budget that drives the green pill display.
  // pill format: "remaining 1200 SGD in flights"
  const world = this as unknown as BudgetWorld
  const match = pill.match(/remaining (\d+(?:\.\d+)?) \w+ in (\w+)/)
  if (match) {
    const expectedRemaining = Number(match[1])
    const category = match[2] as keyof BudgetSummary['allocated']
    const remaining =
      world.lastComputedSummary.allocated[category] -
      world.lastComputedSummary.actual[category]
    expect(Math.round(remaining)).toBe(expectedRemaining)
  }
})

Given(
  'a restaurant booking {string} with cost {string} JPY exists',
  async function (name: string, cost: string) {
    const world = this as unknown as BudgetWorld
    const bookingId = `booking-${name.replace(/\s+/g, '-').toLowerCase()}`
    await world.db.execute(
      `INSERT INTO bookings (id, trip_id, type, status, name, cost_amount, cost_currency, extra_fields, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        bookingId,
        world.currentTripId,
        'restaurant',
        'confirmed',
        name,
        Number(cost),
        'JPY',
        '{}',
        new Date().toISOString(),
        new Date().toISOString(),
      ],
    )
    world.currentBookingId = bookingId
  },
)

Given('the booking is auto-assigned to {string}', function (_category: string) {
  // No-op: auto-assignment is implicit via inferCategoryFromBookingType
})

When(
  "I override the booking's budget category to {string}",
  async function (category: string) {
    const world = this as unknown as BudgetWorld
    await world.budgetService.setBookingOverride({
      bookingId: world.currentBookingId,
      overrideCategory: category as BudgetCategory,
    })
  },
)

Then(
  'a booking_budget_overrides row is persisted with override_category = {string}',
  async function (expected: string) {
    const world = this as unknown as BudgetWorld
    const rows = await world.db.execute(
      `SELECT * FROM booking_budget_overrides WHERE booking_id = ?`,
      [world.currentBookingId],
    )
    expect(rows[0]?.['override_category']).toBe(expected)
  },
)

Then(
  'the budget summary counts the booking under {string} instead of {string}',
  async function (under: string, notUnder: string) {
    const world = this as unknown as BudgetWorld
    let plan = await world.budgetService.getPlanForTrip(world.currentTripId)
    if (!plan) {
      plan = await world.budgetService.createPlan({
        tripId: world.currentTripId,
        homeCurrency: 'SGD',
        totalAmount: 0,
      })
    }
    const summary = await world.budgetService.computeSummary(
      world.currentTripId,
    )
    expect((summary.actual as Record<string, number>)[under]).toBeGreaterThan(0)
    expect((summary.actual as Record<string, number>)[notUnder]).toBe(0)
  },
)

Given(
  'a hotel booking {string} with cost {string} SGD exists',
  async function (name: string, cost: string) {
    const world = this as unknown as BudgetWorld
    const bookingId = `booking-${name.replace(/\s+/g, '-').toLowerCase()}`
    await world.db.execute(
      `INSERT INTO bookings (id, trip_id, type, status, name, cost_amount, cost_currency, extra_fields, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        bookingId,
        world.currentTripId,
        'hotel',
        'confirmed',
        name,
        Number(cost),
        'SGD',
        '{}',
        new Date().toISOString(),
        new Date().toISOString(),
      ],
    )
    world.currentBookingId = bookingId
  },
)

When('I exclude the booking from the budget', async function () {
  const world = this as unknown as BudgetWorld
  await world.budgetService.setBookingOverride({
    bookingId: world.currentBookingId,
    excluded: true,
  })
})

Then(
  'a booking_budget_overrides row is persisted with excluded = {int}',
  async function (expected: number) {
    const world = this as unknown as BudgetWorld
    const rows = await world.db.execute(
      `SELECT * FROM booking_budget_overrides WHERE booking_id = ?`,
      [world.currentBookingId],
    )
    expect(rows[0]?.['excluded']).toBe(expected)
  },
)

Then('the booking is not counted in the budget summary', async function () {
  const world = this as unknown as BudgetWorld
  let plan = await world.budgetService.getPlanForTrip(world.currentTripId)
  if (!plan) {
    plan = await world.budgetService.createPlan({
      tripId: world.currentTripId,
      homeCurrency: 'SGD',
      totalAmount: 0,
    })
  }
  const summary = await world.budgetService.computeSummary(world.currentTripId)
  expect(summary.actual.hotels).toBe(0)
})

Then(
  'the booking card still shows the cost but no budget pill',
  async function () {
    // Service-layer proxy: verify the booking row still exists (cost is visible) but
    // is absent from all category actuals (no budget pill rendered).
    const world = this as unknown as BudgetWorld
    const bookingRows = await world.db.execute(
      `SELECT * FROM bookings WHERE id = ?`,
      [world.currentBookingId],
    )
    expect(bookingRows).toHaveLength(1)
    const summary = await world.budgetService.computeSummary(
      world.currentTripId,
    )
    const totalActual = Object.values(summary.actual).reduce(
      (sum: number, v: number) => sum + v,
      0,
    )
    expect(totalActual).toBe(0)
  },
)
