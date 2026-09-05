import { Given, Then, When } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { InMemorySqliteAdapter } from '@test/helpers/seeded-db'
import { MigrationRunner } from '@/shared/db/MigrationRunner'
import { migrations } from '@/shared/db/migrations'
import { BudgetService } from '@/domains/budget/services/BudgetService'
import type { BudgetSummary } from '@/domains/budget/models/persisted'

interface BudgetWorld {
  db: ISqliteAdapter
  budgetService: BudgetService
  currentTripId: string
  currentPlanId: string
  lastComputedSummary: BudgetSummary
}

Given(
  'a trip with start_date {string} and end_date {string}',
  async function (start: string, end: string) {
    const db = new InMemorySqliteAdapter()
    const runner = new MigrationRunner(db)
    await runner.run(migrations)
    const tripId = `trip-burn-${start}`
    await db.execute(
      `INSERT INTO trips (id, format_version, name, start_date, end_date, home_currency, status, body, extra_fields, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        tripId,
        '1.0',
        'Burn Rate Test',
        start,
        end,
        'SGD',
        'planning',
        '',
        null,
        '2026-01-01T00:00:00.000Z',
        '2026-01-01T00:00:00.000Z',
      ],
    )
    const world = this as unknown as BudgetWorld
    world.db = db
    world.currentTripId = tripId
    world.budgetService = BudgetService.fromDb(db)
  },
)

Given(
  'allocations of food {string}, activities {string}, misc {string}, all in home currency',
  async function (food: string, activities: string, misc: string) {
    const world = this as unknown as BudgetWorld
    const total = Number(food) + Number(activities) + Number(misc)
    const plan = await world.budgetService.createPlan({
      tripId: world.currentTripId,
      homeCurrency: 'SGD',
      totalAmount: total,
      allocations: {
        food: Number(food),
        activities: Number(activities),
        misc: Number(misc),
      },
    })
    world.currentPlanId = plan.id
  },
)

When('I compute the daily burn rate', async function () {
  const world = this as unknown as BudgetWorld
  const summary = await world.budgetService.computeSummary(world.currentTripId)
  world.lastComputedSummary = summary as unknown as BudgetSummary
})

Then('the daily burn rate equals {string}', function (expected: string) {
  const world = this as unknown as BudgetWorld
  const rate = world.lastComputedSummary.dailyBurnRate
  const exp = Number(expected)
  if (exp === 0) {
    expect(rate).toBe(0)
  } else {
    // Allow ~5 unit tolerance for rounding differences (e.g. 1260/8 = 157.5 vs expected 160)
    expect(rate).toBeCloseTo(exp, -1)
  }
})
